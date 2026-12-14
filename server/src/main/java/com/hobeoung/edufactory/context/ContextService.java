package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.agent.Agent;
import com.hobeoung.edufactory.agent.AgentRepository;
import com.hobeoung.edufactory.auth.CurrentUser;
import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.common.TokenCounter;
import com.hobeoung.edufactory.studio.AgentService;
import com.hobeoung.edufactory.system.KnowledgeSettings;
import com.hobeoung.edufactory.system.SettingsService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 컨텍스트 트리·버전·활성화·diff·규칙 흡수 */
@Service
public class ContextService {

  public record Node(UUID contextId, String layer, String role, String name, int activeVersion, int tokenCount,
      boolean hasDraft, UUID categoryId, UUID agentId, Integer agentSeq, Integer agentCount, Integer memoCount) {}

  public record Tree(Node common, List<Node> roles, List<Node> categories, List<Node> agents) {}

  public record Version(UUID id, UUID contextId, int version, String status, int tokenCount, String changeNote,
      String content, UUID createdBy, String createdAt, String activatedAt) {}

  public record UsedBy(UUID agentId, int seq, String name, int runningSessions) {}

  public record Caps(int limit, int warnAt) {}

  public record Suggestion(String type, UUID id, String text) {}

  public record Detail(UUID contextId, String layer, String role, String name, int activeVersion, int tokenCount,
      boolean hasDraft, UUID categoryId, UUID agentId, Integer agentSeq, Integer agentCount, Integer memoCount,
      List<Version> versions, List<UsedBy> usedBy, Caps caps, List<Suggestion> suggestions) {}

  public record DiffLine(String type, String text) {}

  public record Activation(int activeVersion, int affectedAgents, int runningSessions) {}

  private final ContextRepository repo;
  private final CategoryRepository categories;
  private final CategoryService categoryService;
  private final AgentRepository agents;
  private final ContextRuleService rules;
  private final SettingsService settings;
  private final AgentService runs;

  public ContextService(ContextRepository repo, CategoryRepository categories, CategoryService categoryService,
      AgentRepository agents, ContextRuleService rules, SettingsService settings, AgentService runs) {
    this.repo = repo;
    this.categories = categories;
    this.categoryService = categoryService;
    this.agents = agents;
    this.rules = rules;
    this.settings = settings;
    this.runs = runs;
  }

  // ---------- 조회 ----------

  public Tree tree() {
    Node common = null;
    List<Node> roles = new ArrayList<>();
    List<Node> cats = new ArrayList<>();
    List<Node> ags = new ArrayList<>();
    Map<UUID, Agent> agentById = new HashMap<>();
    agents.list(null, null, null, null).forEach(a -> agentById.put(a.id(), a));
    for (ContextRepository.ContextRow c : repo.all()) {
      Node n = node(c, agentById);
      switch (c.layer()) {
        case ContextRepository.LAYER_COMMON -> common = n;
        case ContextRepository.LAYER_ROLE -> roles.add(n);
        case ContextRepository.LAYER_CATEGORY -> cats.add(n);
        default -> {
          Agent a = agentById.get(c.agentId());
          if (a != null && "ACTIVE".equals(a.status())) {
            ags.add(n);
          }
        }
      }
    }
    roles.sort((a, b) -> Agent.MAKER.equals(a.role()) ? -1 : 1);
    ags.sort((a, b) -> Integer.compare(a.agentSeq() == null ? 0 : a.agentSeq(), b.agentSeq() == null ? 0 : b.agentSeq()));
    return new Tree(common, roles, cats, ags);
  }

  private Node node(ContextRepository.ContextRow c, Map<UUID, Agent> agentById) {
    int tokens = repo.active(c.id()).map(ContextRepository.VersionRow::tokenCount).orElse(0);
    boolean draft = repo.draft(c.id()).isPresent();
    Integer agentCount = null;
    Integer memoCount = null;
    Integer seq = null;
    String name = c.name();
    if (ContextRepository.LAYER_CATEGORY.equals(c.layer()) && c.categoryId() != null) {
      agentCount = categories.agentCount(c.categoryId());
    } else if (ContextRepository.LAYER_AGENT.equals(c.layer()) && c.agentId() != null) {
      Agent a = agentById.get(c.agentId());
      if (a != null) {
        seq = a.seq();
        name = a.name();
        memoCount = agents.counts(a.id()).memos();
      }
    } else if (ContextRepository.LAYER_COMMON.equals(c.layer())) {
      agentCount = (int) agentById.values().stream().filter(a -> "ACTIVE".equals(a.status())).count();
    } else if (ContextRepository.LAYER_ROLE.equals(c.layer())) {
      agentCount = (int) agentById.values().stream()
          .filter(a -> "ACTIVE".equals(a.status()) && c.role().equals(a.type())).count();
    }
    return new Node(c.id(), c.layer(), c.role(), name, c.activeVersion(), tokens, draft, c.categoryId(), c.agentId(),
        seq, agentCount, memoCount);
  }

  public Detail detail(UUID id) {
    ContextRepository.ContextRow c = repo.get(id);
    Map<UUID, Agent> agentById = new HashMap<>();
    agents.list(null, null, null, null).forEach(a -> agentById.put(a.id(), a));
    Node n = node(c, agentById);
    List<Version> versions = repo.versions(id, false).stream().map(ContextService::version).toList();
    List<UsedBy> usedBy = usedBy(c, agentById).stream().map(a -> new UsedBy(a.id(), a.seq(), a.name(),
        (int) agents.sessionIds(a.id()).stream().filter(runs::isRunning).count())).toList();
    List<Suggestion> suggestions = new ArrayList<>();
    if (ContextRepository.LAYER_CATEGORY.equals(c.layer()) && c.categoryId() != null) {
      categories.find(c.categoryId()).ifPresent(cat -> categoryService.matchingRules(cat).stream()
          .filter(ContextRule::enabled)
          .forEach(r -> suggestions.add(new Suggestion("rule", r.id(), r.name() + " — " + preview(r.injection()
              .instruction())))));
    }
    return new Detail(n.contextId(), n.layer(), n.role(), n.name(), n.activeVersion(), n.tokenCount(), n.hasDraft(),
        n.categoryId(), n.agentId(), n.agentSeq(), n.agentCount(), n.memoCount(), versions, usedBy, caps(c),
        suggestions);
  }

  private static String preview(String s) {
    if (s == null) {
      return "";
    }
    String one = s.replaceAll("\\s+", " ").strip();
    return one.length() > 60 ? one.substring(0, 60) + "…" : one;
  }

  public Version version(UUID contextId, int v) {
    return version(repo.version(contextId, v).orElseThrow(() -> ApiException.notFound("버전")));
  }

  private static Version version(ContextRepository.VersionRow r) {
    return new Version(r.id(), r.contextId(), r.version(), r.status(), r.tokenCount(), r.changeNote(), r.content(),
        r.createdBy(), r.createdAt(), r.activatedAt());
  }

  /** 이 컨텍스트가 적용되는 활성 에이전트 */
  List<Agent> usedBy(ContextRepository.ContextRow c, Map<UUID, Agent> agentById) {
    return agentById.values().stream().filter(a -> "ACTIVE".equals(a.status())).filter(a -> switch (c.layer()) {
      case ContextRepository.LAYER_COMMON -> true;
      case ContextRepository.LAYER_ROLE -> c.role().equals(a.type());
      case ContextRepository.LAYER_CATEGORY -> c.categoryId() != null && c.categoryId().equals(a.categoryId());
      default -> c.agentId() != null && c.agentId().equals(a.id());
    }).sorted((a, b) -> Integer.compare(a.seq(), b.seq())).toList();
  }

  public Caps caps(ContextRepository.ContextRow c) {
    KnowledgeSettings.ContextCaps caps = settings.knowledge().contextCaps();
    int limit = switch (c.layer()) {
      case ContextRepository.LAYER_COMMON, ContextRepository.LAYER_ROLE -> caps.l0l1();
      case ContextRepository.LAYER_CATEGORY -> caps.l2();
      default -> caps.l3memo();
    };
    return new Caps(limit, (int) Math.round(limit * 0.75));
  }

  // ---------- 편집 ----------

  public int previewTokens(String content) {
    return TokenCounter.estimate(content);
  }

  /** 초안 저장 (있으면 갱신). 상한을 넘으면 400 CONTEXT_TOO_LARGE */
  @Transactional
  public Version saveDraft(UUID id, String content, String changeNote, UUID userId) {
    ContextRepository.ContextRow c = repo.get(id);
    requirePermission(c);
    String body = content == null ? "" : content.strip();
    int tokens = TokenCounter.estimate(body);
    assertWithinCap(c, tokens);
    ContextRepository.VersionRow draft = repo.draft(id).orElse(null);
    if (draft != null) {
      repo.updateDraft(draft.id(), body, Sql.str(changeNote), tokens);
      return version(repo.version(id, draft.version()).orElseThrow());
    }
    int v = repo.nextVersion(id);
    repo.insertVersion(id, v, body, Sql.str(changeNote), tokens, ContextRepository.STATUS_DRAFT,
        Map.of("type", "manual"), userId);
    return version(repo.version(id, v).orElseThrow());
  }

  /** L0+L1 은 합산, L2·L3 은 단독으로 상한 검사 */
  void assertWithinCap(ContextRepository.ContextRow c, int tokens) {
    Caps caps = caps(c);
    int others = 0;
    if (ContextRepository.LAYER_COMMON.equals(c.layer())) {
      others = repo.all().stream().filter(x -> ContextRepository.LAYER_ROLE.equals(x.layer()))
          .mapToInt(x -> repo.active(x.id()).map(ContextRepository.VersionRow::tokenCount).orElse(0)).max().orElse(0);
    } else if (ContextRepository.LAYER_ROLE.equals(c.layer())) {
      others = repo.common().flatMap(x -> repo.active(x.id())).map(ContextRepository.VersionRow::tokenCount).orElse(0);
    }
    if (tokens + others > caps.limit()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "CONTEXT_TOO_LARGE",
          "컨텍스트가 상한(" + caps.limit() + " 토큰)을 넘습니다: " + (tokens + others) + " 토큰");
    }
  }

  void requirePermission(ContextRepository.ContextRow c) {
    if (ContextRepository.LAYER_COMMON.equals(c.layer()) || ContextRepository.LAYER_ROLE.equals(c.layer())) {
      CurrentUser.requireAdmin();
    }
  }

  @Transactional
  public Activation activate(UUID id, int v) {
    ContextRepository.ContextRow c = repo.get(id);
    requirePermission(c);
    ContextRepository.VersionRow target = repo.version(id, v).orElseThrow(() -> ApiException.notFound("버전"));
    if (ContextRepository.STATUS_ACTIVE.equals(target.status())) {
      throw ApiException.badRequest("이미 활성 버전입니다");
    }
    if (ContextRepository.STATUS_SUPERSEDED.equals(target.status())) {
      return reactivate(id, v);
    }
    assertWithinCap(c, target.tokenCount());
    repo.activate(id, v);
    return activation(c, v);
  }

  /** 이전 버전을 새 번호로 복사해 활성화 */
  @Transactional
  public Activation reactivate(UUID id, int v) {
    ContextRepository.ContextRow c = repo.get(id);
    requirePermission(c);
    ContextRepository.VersionRow src = repo.version(id, v).orElseThrow(() -> ApiException.notFound("버전"));
    repo.deleteDraft(id);
    int next = repo.nextVersion(id);
    repo.insertVersion(id, next, src.content(), "v" + v + " 내용으로 되돌림", src.tokenCount(),
        ContextRepository.STATUS_DRAFT, Map.of("type", "reactivate", "from", v), CurrentUser.idOrNull());
    repo.activate(id, next);
    return activation(c, next);
  }

  private Activation activation(ContextRepository.ContextRow c, int v) {
    Map<UUID, Agent> agentById = new HashMap<>();
    agents.list(null, null, null, null).forEach(a -> agentById.put(a.id(), a));
    List<Agent> used = usedBy(c, agentById);
    int running = (int) used.stream().flatMap(a -> agents.sessionIds(a.id()).stream()).filter(runs::isRunning).count();
    return new Activation(v, used.size(), running);
  }

  /** 줄 단위 LCS diff */
  public List<DiffLine> diff(UUID id, int from, int to) {
    String a = repo.version(id, from).map(ContextRepository.VersionRow::content).orElse("");
    String b = repo.version(id, to).map(ContextRepository.VersionRow::content).orElse("");
    return diffLines(a.lines().toList(), b.lines().toList());
  }

  static List<DiffLine> diffLines(List<String> a, List<String> b) {
    int n = a.size();
    int m = b.size();
    int[][] lcs = new int[n + 1][m + 1];
    for (int i = n - 1; i >= 0; i--) {
      for (int j = m - 1; j >= 0; j--) {
        lcs[i][j] = a.get(i).equals(b.get(j)) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    List<DiffLine> out = new ArrayList<>();
    int i = 0;
    int j = 0;
    while (i < n && j < m) {
      if (a.get(i).equals(b.get(j))) {
        out.add(new DiffLine("same", a.get(i)));
        i++;
        j++;
      } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
        out.add(new DiffLine("del", a.get(i++)));
      } else {
        out.add(new DiffLine("add", b.get(j++)));
      }
    }
    while (i < n) {
      out.add(new DiffLine("del", a.get(i++)));
    }
    while (j < m) {
      out.add(new DiffLine("add", b.get(j++)));
    }
    return out;
  }

  /** 규칙의 지침을 이 컨텍스트 초안 끝에 붙이고 규칙을 끈다 */
  @Transactional
  public Detail absorbRule(UUID id, UUID ruleId, UUID userId) {
    ContextRepository.ContextRow c = repo.get(id);
    requirePermission(c);
    ContextRule r = rules.get(ruleId);
    if (r.injection().instruction() == null) {
      throw ApiException.badRequest("이 규칙에는 지침이 없어 옮길 내용이 없습니다");
    }
    String base = repo.draft(id).or(() -> repo.active(id)).map(ContextRepository.VersionRow::content).orElse("");
    String merged = base.strip() + "\n\n## 규칙에서 옮김 — " + r.name() + "\n" + r.injection().instruction().strip() + "\n";
    saveDraft(id, merged, "규칙 「" + r.name() + "」 지침 흡수", userId);
    rules.update(ruleId, new ContextRuleService.RuleInput(null, null, false, null, null, null));
    return detail(id);
  }

  // ---------- 생성 (에이전트·시드) ----------

  /** 에이전트의 L3 컨텍스트 v1(활성) 생성 */
  public UUID createAgentContext(Agent agent, String content, UUID userId) {
    String body = content == null || content.isBlank()
        ? "# " + agent.name() + " — 개별 컨텍스트\n## 목적\n- \n## 구성\n- \n## 금지·주의\n- " : content.strip();
    UUID ctxId = repo.create(ContextRepository.LAYER_AGENT, agent.type(), null, agent.id(), agent.name());
    repo.insertVersion(ctxId, 1, body, "에이전트 생성", TokenCounter.estimate(body), ContextRepository.STATUS_ACTIVE,
        Map.of("type", "manual"), userId);
    return ctxId;
  }

  /** 시드: 층 하나를 v1 활성으로 (이미 있으면 건너뜀) */
  public boolean seed(String layer, String role, String name, String content) {
    boolean exists = switch (layer) {
      case ContextRepository.LAYER_COMMON -> repo.common().isPresent();
      case ContextRepository.LAYER_ROLE -> repo.role(role).isPresent();
      default -> true;
    };
    if (exists) {
      return false;
    }
    UUID ctxId = repo.create(layer, role, null, null, name);
    repo.insertVersion(ctxId, 1, content.strip(), "이관 시드 (개편 전 시스템 프롬프트)", TokenCounter.estimate(content),
        ContextRepository.STATUS_ACTIVE, Map.of("type", "seed"), null);
    return true;
  }

  public Map<String, Object> rawBlocks(List<ContextAssembler.Preview> previews) {
    List<Map<String, Object>> blocks = new ArrayList<>();
    for (ContextAssembler.Preview p : previews) {
      Map<String, Object> b = new LinkedHashMap<>();
      b.put("layer", p.layer());
      b.put("text", p.text());
      blocks.add(b);
    }
    return Map.of("blocks", blocks);
  }
}
