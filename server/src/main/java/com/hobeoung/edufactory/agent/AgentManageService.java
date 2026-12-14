package com.hobeoung.edufactory.agent;

import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.context.Category;
import com.hobeoung.edufactory.context.CategoryRepository;
import com.hobeoung.edufactory.context.Conditions;
import com.hobeoung.edufactory.context.ContextAssembler;
import com.hobeoung.edufactory.context.ContextRepository;
import com.hobeoung.edufactory.context.ContextRule;
import com.hobeoung.edufactory.context.ContextRuleService;
import com.hobeoung.edufactory.context.ContextService;
import com.hobeoung.edufactory.context.RuleMatcher;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import com.hobeoung.edufactory.label.LabelRef;
import com.hobeoung.edufactory.label.LabelService;
import com.hobeoung.edufactory.studio.AgentService;
import com.hobeoung.edufactory.studio.ConversationRepository;
import com.hobeoung.edufactory.system.SettingsService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 에이전트 생성·조회·세션 생성·이관 에이전트 */
@Service
public class AgentManageService {

  public static final String UNCLASSIFIED = "이관 · 미분류";

  public record CategoryRef(UUID id, String name, List<LabelRef> labels) {}

  public record Summary(UUID id, int seq, String name, String type, CategoryRef category, int contextLayers,
      int sessionCount, int memoCount, AgentRepository.LastSession lastSession, List<String> runningSessionIds,
      String model, String effort, double costUsd, String status, String createdAt, String updatedAt) {}

  public record LayerRef(UUID contextId, String name, int version, int tokenCount, boolean hasDraft) {}

  public record ScopeView(KnowledgeScope effective, KnowledgeScope own, KnowledgeScope inherited) {}

  public record RuleRef(UUID id, String name, int priority) {}

  public record Detail(UUID id, int seq, String name, String type, CategoryRef category, int contextLayers,
      int sessionCount, int memoCount, AgentRepository.LastSession lastSession, List<String> runningSessionIds,
      String model, String effort, double costUsd, String status, String createdAt, String updatedAt,
      ScopeView knowledgeScope, Map<String, LayerRef> context, List<AgentMemo> memos, List<RuleRef> rules,
      UUID firstSessionId) {}

  public record Create(String name, String type, UUID categoryId, String individualContext,
      KnowledgeScope knowledgeScope, String model, String effort, UUID importMemoFromAgentId,
      Boolean createFirstSession) {}

  public record Patch(String name, KnowledgeScope knowledgeScope, String model, String effort, String status,
      Boolean clearModel) {}

  private final AgentRepository repo;
  private final AgentMemoRepository memos;
  private final CategoryRepository categories;
  private final ContextRepository contexts;
  private final ContextService contextService;
  private final ContextAssembler assembler;
  private final ConversationRepository conversations;
  private final LabelService labels;
  private final ContextRuleService rules;
  private final SettingsService settings;
  private final AgentService runs;

  public AgentManageService(AgentRepository repo, AgentMemoRepository memos, CategoryRepository categories,
      ContextRepository contexts, ContextService contextService, ContextAssembler assembler,
      ConversationRepository conversations, LabelService labels, ContextRuleService rules, SettingsService settings,
      AgentService runs) {
    this.repo = repo;
    this.memos = memos;
    this.categories = categories;
    this.contexts = contexts;
    this.contextService = contextService;
    this.assembler = assembler;
    this.conversations = conversations;
    this.labels = labels;
    this.rules = rules;
    this.settings = settings;
    this.runs = runs;
  }

  // ---------- 조회 ----------

  public List<Summary> list(String status, String q, UUID categoryId, String type) {
    return repo.list(status == null ? "ACTIVE" : status, q, categoryId, type).stream().map(this::summary).toList();
  }

  public Summary summary(Agent a) {
    AgentRepository.Counts c = repo.counts(a.id());
    List<String> running = repo.sessionIds(a.id()).stream().filter(runs::isRunning).map(UUID::toString).toList();
    return new Summary(a.id(), a.seq(), a.name(), a.type(), categoryRef(a.categoryId()),
        a.categoryId() == null ? 3 : 4, c.sessions(), c.memos(), repo.lastSession(a.id()).orElse(null), running,
        a.model(), a.effort(), round(c.costUsd()), a.status(), a.createdAt(), a.updatedAt());
  }

  private CategoryRef categoryRef(UUID categoryId) {
    if (categoryId == null) {
      return null;
    }
    return categories.find(categoryId).map(c -> {
      Map<UUID, LabelRef> refs = labels.refs(c.labelIds());
      return new CategoryRef(c.id(), c.name(), c.labelIds().stream().filter(refs::containsKey).map(refs::get).toList());
    }).orElse(null);
  }

  public Detail detail(UUID id) {
    return detail(repo.get(id), null);
  }

  Detail detail(Agent a, UUID firstSessionId) {
    Summary s = summary(a);
    Category cat = a.categoryId() == null ? null : categories.find(a.categoryId()).orElse(null);
    KnowledgeScope inherited = cat == null ? KnowledgeScope.empty() : cat.scopeWithLabels();
    ScopeView scope = new ScopeView(a.knowledgeScope().over(inherited), a.knowledgeScope(), inherited);
    Map<String, LayerRef> layers = new LinkedHashMap<>();
    layers.put("L0", contexts.common().map(this::layerRef).orElse(null));
    layers.put("L1", contexts.role(a.grader() ? Agent.GRADER : Agent.MAKER).map(this::layerRef).orElse(null));
    layers.put("L2", cat == null ? null : contexts.category(cat.id()).map(this::layerRef).orElse(null));
    layers.put("L3", contexts.agent(a.id()).map(this::layerRef).orElse(null));
    List<RuleRef> applicable = new ArrayList<>();
    Conditions probe = defaultConditions(a, cat);
    for (ContextRule r : rules.list()) {
      if (r.enabled() && RuleMatcher.matches(r.condition(), probe, "", a.id(), a.categoryId())) {
        applicable.add(new RuleRef(r.id(), r.name(), r.priority()));
      }
    }
    return new Detail(s.id(), s.seq(), s.name(), s.type(), s.category(), s.contextLayers(), s.sessionCount(),
        s.memoCount(), s.lastSession(), s.runningSessionIds(), s.model(), s.effort(), s.costUsd(), s.status(),
        s.createdAt(), s.updatedAt(), scope, layers, memos.list(a.id(), false), applicable, firstSessionId);
  }

  private LayerRef layerRef(ContextRepository.ContextRow c) {
    int tokens = contexts.active(c.id()).map(ContextRepository.VersionRow::tokenCount).orElse(0);
    return new LayerRef(c.id(), c.name(), c.activeVersion(), tokens, contexts.draft(c.id()).isPresent());
  }

  /** 우측 「컨텍스트」 탭·모달 미리보기 */
  public Map<String, Object> preview(UUID id) {
    ContextAssembler.Assembled a = assembler.assemble(repo.get(id));
    List<Map<String, Object>> blocks = new ArrayList<>();
    for (ContextAssembler.Preview p : a.preview()) {
      Map<String, Object> b = new LinkedHashMap<>();
      b.put("layer", p.layer());
      b.put("name", p.name());
      b.put("version", p.version());
      b.put("tokens", p.tokens());
      b.put("cacheBreak", p.cacheBreak());
      b.put("contextId", p.contextId());
      blocks.add(b);
    }
    return Map.of("blocks", blocks, "totalTokens", a.tokens());
  }

  public Map<String, Object> raw(UUID id) {
    return contextService.rawBlocks(assembler.assemble(repo.get(id)).preview());
  }

  // ---------- 생성·수정 ----------

  @Transactional
  public Detail create(Create in, UUID userId) {
    String name = Sql.str(in.name());
    if (name == null) {
      throw ApiException.badRequest("에이전트 이름을 입력하세요");
    }
    String type = Agent.GRADER.equals(in.type()) ? Agent.GRADER : Agent.MAKER;
    Category cat = in.categoryId() == null ? null : categories.get(in.categoryId());
    String model = Sql.str(in.model());
    String effort = Sql.str(in.effort());
    if (model != null && !SettingsService.MODELS.contains(model)) {
      throw ApiException.badRequest("지원하지 않는 모델입니다");
    }
    if (effort != null && !SettingsService.EFFORTS.contains(effort)) {
      throw ApiException.badRequest("지원하지 않는 effort 입니다");
    }
    UUID id = repo.insert(repo.nextSeq(), name, type, cat == null ? null : cat.id(), in.knowledgeScope(), model,
        effort, userId);
    Agent agent = repo.get(id);
    contextService.createAgentContext(agent, in.individualContext(), userId);
    if (in.importMemoFromAgentId() != null) {
      importMemos(id, in.importMemoFromAgentId(), null);
    }
    UUID first = null;
    if (in.createFirstSession() == null || in.createFirstSession()) {
      first = createSession(id, null, null, userId).id();
    }
    return detail(agent, first);
  }

  @Transactional
  public Detail update(UUID id, Patch in) {
    Agent a = repo.get(id);
    String name = in.name() == null ? null : Sql.str(in.name());
    if (in.status() != null && !List.of("ACTIVE", "ARCHIVED").contains(in.status())) {
      throw ApiException.badRequest("상태는 ACTIVE·ARCHIVED 중 하나입니다");
    }
    if (in.model() != null && !in.model().isBlank() && !SettingsService.MODELS.contains(in.model())) {
      throw ApiException.badRequest("지원하지 않는 모델입니다");
    }
    repo.update(id, name, in.knowledgeScope(), Sql.str(in.model()), Sql.str(in.effort()), in.status(),
        Boolean.TRUE.equals(in.clearModel()));
    if (name != null && !name.equals(a.name())) {
      contexts.agent(id).ifPresent(c -> contexts.rename(c.id(), name));
    }
    return detail(repo.get(id), null);
  }

  public void delete(UUID id) {
    repo.get(id);
    if (repo.sessionIds(id).stream().anyMatch(runs::isRunning)) {
      throw new ApiException(HttpStatus.CONFLICT, "BUSY", "세션이 생성 중인 에이전트는 삭제할 수 없습니다");
    }
    repo.delete(id);
  }

  /** 다른 에이전트의 활성 메모를 복사 (원본과 독립) */
  @Transactional
  public List<AgentMemo> importMemos(UUID agentId, UUID fromAgentId, List<UUID> memoIds) {
    repo.get(agentId);
    repo.get(fromAgentId);
    for (AgentMemo m : memos.list(fromAgentId, true)) {
      if (memoIds != null && !memoIds.contains(m.id())) {
        continue;
      }
      String content = (m.sessionNo() == null ? "" : "[가져옴 · 세션 " + m.sessionNo() + "] ") + m.content();
      memos.insert(agentId, AgentMemo.IMPORTED, content, m.tokenCount(), m.pinned(), m.id());
    }
    return memos.list(agentId, false);
  }

  // ---------- 세션 ----------

  /** 새 세션 — 조건 칩은 마지막 세션 → 카테고리 기본 조건 순으로 채운다 */
  @Transactional
  public ConversationRepository.Summary createSession(UUID agentId, String title, Conditions conditions, UUID userId) {
    Agent a = repo.get(agentId);
    if (!"ACTIVE".equals(a.status())) {
      throw ApiException.badRequest("보관된 에이전트에는 세션을 만들 수 없습니다");
    }
    Conditions c = conditions;
    if (c == null) {
      c = repo.lastSession(agentId).flatMap(s -> conversations.find(s.id())).map(ConversationRepository.Summary::conditions)
          .orElse(null);
    }
    if (c == null) {
      c = defaultConditions(a, a.categoryId() == null ? null : categories.find(a.categoryId()).orElse(null));
    }
    UUID id = conversations.create(title, c, userId);
    repo.attachSession(id, agentId, repo.nextSessionNo(agentId));
    return conversations.get(id);
  }

  /** 카테고리 기본 조건 + 라벨 집합 */
  static Conditions defaultConditions(Agent a, Category cat) {
    if (cat == null) {
      return Conditions.empty();
    }
    Conditions d = cat.defaultConditions() == null ? Conditions.empty() : cat.defaultConditions();
    List<UUID> labelIds = a.knowledgeScope().labelIds() != null ? a.knowledgeScope().labelIds() : cat.labelIds();
    return new Conditions(d.outputKind(), labelIds, d.materialIds(), d.questionTypes(), d.itemCount(), d.totalScore(),
        d.targetCorrectRate(), d.audience(), d.creativity(), d.extra());
  }

  /** 이관 에이전트(seq 0) — 없으면 만든다. categoryId 가 있으면 그 카테고리에 속한다 */
  @Transactional
  public Agent migrationAgent(String name, UUID categoryId) {
    return repo.findMigrated(name).orElseGet(() -> {
      UUID id = repo.insert(0, name, Agent.MAKER, categoryId, KnowledgeScope.empty(), null, null, null);
      Agent a = repo.get(id);
      contextService.createAgentContext(a, "# " + name + "\n개편 전 대화를 모아 둔 에이전트입니다. 필요하면 내용을 채우세요.", null);
      return a;
    });
  }

  /** 에이전트 없이 만들어진(구버전 웹) 대화를 「이관 · 미분류」에 붙인다 */
  @Transactional
  public void attachUnclassified(UUID conversationId) {
    if (repo.findByConversation(conversationId).isPresent()) {
      return;
    }
    Agent a = migrationAgent(UNCLASSIFIED, null);
    repo.attachSession(conversationId, a.id(), repo.nextSessionNo(a.id()));
  }

  private static double round(double v) {
    return Math.round(v * 10000) / 10000.0;
  }
}
