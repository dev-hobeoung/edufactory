package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import com.hobeoung.edufactory.label.LabelRef;
import com.hobeoung.edufactory.label.LabelService;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 카테고리 = 라벨 집합 + L2 컨텍스트 + 기본 조건 + 지식 범위 */
@Service
public class CategoryService {

  public record View(UUID id, String name, String description, List<UUID> labelIds, List<LabelRef> labels,
      Conditions defaultConditions, KnowledgeScope knowledgeScope, UUID contextId, int activeVersion, int tokenCount,
      int agentCount, String status, String createdAt, String updatedAt) {}

  public record Input(String name, String description, List<UUID> labelIds, Conditions defaultConditions,
      KnowledgeScope knowledgeScope, String status) {}

  static final String L2_TEMPLATE = """
      # %s — 카테고리 컨텍스트
      ## 세트 형식
      - (문항 수·배점·발문 어투·특수 문항 위치)
      ## 난이도
      - (대상 집단 수준 · 예측 대비 보정)
      ## 소재
      - (번갈아 쓸 소재 · 같은 차수 안 중복 금지)
      ## 채점 관례
      - (서술형 채점기준 쪼개기 · 부분 점수)
      """;

  private final CategoryRepository repo;
  private final ContextRepository contexts;
  private final LabelService labels;
  private final ContextRuleService rules;

  public CategoryService(CategoryRepository repo, ContextRepository contexts, LabelService labels,
      ContextRuleService rules) {
    this.repo = repo;
    this.contexts = contexts;
    this.labels = labels;
    this.rules = rules;
  }

  public List<View> list(boolean includeArchived) {
    return repo.list(includeArchived).stream().map(this::view).toList();
  }

  public View view(UUID id) {
    return view(repo.get(id));
  }

  public View view(Category c) {
    ContextRepository.ContextRow ctx = contexts.category(c.id()).orElse(null);
    int tokens = ctx == null ? 0 : contexts.active(ctx.id()).map(ContextRepository.VersionRow::tokenCount).orElse(0);
    Map<UUID, LabelRef> refs = labels.refs(c.labelIds());
    List<LabelRef> lr = c.labelIds().stream().filter(refs::containsKey).map(refs::get).toList();
    return new View(c.id(), c.name(), c.description(), c.labelIds(), lr, c.defaultConditions(), c.knowledgeScope(),
        ctx == null ? null : ctx.id(), ctx == null ? 0 : ctx.activeVersion(), tokens, repo.agentCount(c.id()),
        c.status(), c.createdAt(), c.updatedAt());
  }

  @Transactional
  public View create(Input in, UUID userId) {
    String name = Sql.str(in.name());
    if (name == null) {
      throw ApiException.badRequest("카테고리 이름을 입력하세요");
    }
    if (repo.findByName(name).isPresent()) {
      throw ApiException.conflict("같은 이름의 카테고리가 있습니다");
    }
    List<UUID> labelIds = validLabels(in.labelIds());
    UUID id = repo.insert(name, Sql.str(in.description()), labelIds, in.defaultConditions(), in.knowledgeScope());
    ensureContext(repo.get(id), userId);
    return view(id);
  }

  /** L2 컨텍스트가 없으면 템플릿 v1(활성)과 함께 만든다 */
  public UUID ensureContext(Category c, UUID userId) {
    return contexts.category(c.id()).map(ContextRepository.ContextRow::id).orElseGet(() -> {
      UUID ctxId = contexts.create(ContextRepository.LAYER_CATEGORY, null, c.id(), null, c.name());
      String body = String.format(L2_TEMPLATE, c.name());
      contexts.insertVersion(ctxId, 1, body, "카테고리 생성 템플릿", com.hobeoung.edufactory.common.TokenCounter.estimate(body),
          ContextRepository.STATUS_ACTIVE, Map.of("type", "template"), userId);
      return ctxId;
    });
  }

  @Transactional
  public View update(UUID id, Input in) {
    Category c = repo.get(id);
    String name = in.name() == null ? null : Sql.str(in.name());
    if (name != null && !name.equals(c.name()) && repo.findByName(name).isPresent()) {
      throw ApiException.conflict("같은 이름의 카테고리가 있습니다");
    }
    repo.update(id, name, in.description() == null ? null : Sql.str(in.description()),
        in.labelIds() == null ? null : validLabels(in.labelIds()), in.defaultConditions(), in.knowledgeScope(),
        in.status());
    if (name != null) {
      contexts.category(id).ifPresent(ctx -> contexts.rename(ctx.id(), name));
    }
    return view(id);
  }

  /** 에이전트가 있으면 보관, 없으면 삭제 */
  @Transactional
  public boolean delete(UUID id) {
    repo.get(id);
    if (repo.agentCount(id) > 0) {
      repo.update(id, null, null, null, null, null, "ARCHIVED");
      return false;
    }
    repo.delete(id);
    return true;
  }

  private List<UUID> validLabels(List<UUID> ids) {
    if (ids == null) {
      return List.of();
    }
    Map<UUID, LabelRef> refs = labels.refs(ids);
    List<UUID> out = new ArrayList<>();
    for (UUID id : ids) {
      if (refs.containsKey(id) && !out.contains(id)) {
        out.add(id);
      }
    }
    return out;
  }

  /** 조건이 이 카테고리의 라벨 집합과 같은 규칙(라벨 any 절 하나뿐인 규칙) → 「컨텍스트로 옮기기」 후보 */
  public List<ContextRule> matchingRules(Category c) {
    Set<String> want = new HashSet<>(c.labelIds().stream().map(UUID::toString).toList());
    if (want.isEmpty()) {
      return List.of();
    }
    List<ContextRule> out = new ArrayList<>();
    for (ContextRule r : rules.list()) {
      List<ContextRule.Clause> clauses = r.condition().clauses();
      if (clauses.size() != 1 || !"labels".equals(clauses.get(0).field()) || r.injection().instruction() == null) {
        continue;
      }
      if (new HashSet<>(clauses.get(0).values()).equals(want)) {
        out.add(r);
      }
    }
    return out;
  }

  /** 규칙 조건과 같은 카테고리 id (규칙 카드 안내용) */
  public UUID categoryMatching(ContextRule r) {
    List<ContextRule.Clause> clauses = r.condition().clauses();
    if (clauses.size() != 1 || !"labels".equals(clauses.get(0).field())) {
      return null;
    }
    Set<String> want = new HashSet<>(clauses.get(0).values());
    for (Category c : repo.list(false)) {
      if (!c.labelIds().isEmpty() && new HashSet<>(c.labelIds().stream().map(UUID::toString).toList()).equals(want)) {
        return c.id();
      }
    }
    return null;
  }
}
