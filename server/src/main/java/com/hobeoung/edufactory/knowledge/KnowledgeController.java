package com.hobeoung.edufactory.knowledge;

import com.hobeoung.edufactory.agent.Agent;
import com.hobeoung.edufactory.agent.AgentMemoRepository;
import com.hobeoung.edufactory.agent.AgentRepository;
import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.context.CategoryRepository;
import com.hobeoung.edufactory.context.Conditions;
import com.hobeoung.edufactory.material.SearchService;
import com.hobeoung.edufactory.system.KnowledgeSettings;
import com.hobeoung.edufactory.system.SettingsService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 지식베이스 — 요약 통계 · 검색 테스트(에이전트 범위) · 난이도 재계산 */
@RestController
@RequestMapping("/knowledge")
public class KnowledgeController {

  private final NamedParameterJdbcTemplate jdbc;
  private final KnowledgeRetriever retriever;
  private final DifficultyAttributeService difficulty;
  private final SearchService search;
  private final AgentRepository agents;
  private final AgentMemoRepository memos;
  private final CategoryRepository categories;
  private final SettingsService settings;

  public KnowledgeController(NamedParameterJdbcTemplate jdbc, KnowledgeRetriever retriever,
      DifficultyAttributeService difficulty, SearchService search, AgentRepository agents, AgentMemoRepository memos,
      CategoryRepository categories, SettingsService settings) {
    this.jdbc = jdbc;
    this.retriever = retriever;
    this.difficulty = difficulty;
    this.search = search;
    this.agents = agents;
    this.memos = memos;
    this.categories = categories;
    this.settings = settings;
  }

  @GetMapping("/stats")
  public Map<String, Object> stats() {
    Map<String, Object> out = new LinkedHashMap<>();
    Map<String, Object> materials = new LinkedHashMap<>();
    materials.put("total", count("SELECT count(*) FROM ef_material"));
    materials.put("byKind", group("SELECT kind AS k, count(*) AS n FROM ef_material GROUP BY kind"));
    materials.put("byOrigin", group("SELECT coalesce(origin, 'NONE') AS k, count(*) AS n FROM ef_material GROUP BY 1"));
    out.put("materials", materials);
    out.put("chunks", count("SELECT count(*) FROM ef_chunk"));
    out.put("embedded", count("SELECT count(*) FROM ef_chunk WHERE embedding IS NOT NULL"));
    out.put("scoredItems", count("SELECT count(*) FROM ef_item_stat"));
    out.put("scoreSets", count("SELECT count(*) FROM ef_score_set"));
    out.put("respondents", count("SELECT count(DISTINCT (score_set_id, student_key)) FROM ef_score_entry"));
    Map<String, Object> cov = new LinkedHashMap<>();
    cov.put("measured", count("SELECT count(*) FROM ef_material WHERE difficulty_basis = 'MEASURED'"));
    cov.put("proxy", count("SELECT count(*) FROM ef_material WHERE difficulty_basis = 'PROXY'"));
    cov.put("manual", count("SELECT count(*) FROM ef_material WHERE difficulty_basis = 'MANUAL'"));
    cov.put("none", count("SELECT count(*) FROM ef_material WHERE difficulty_basis IS NULL"));
    out.put("difficultyCoverage", cov);
    out.put("originCoverage", Map.of("withOrigin", count("SELECT count(*) FROM ef_material WHERE origin IS NOT NULL"),
        "total", count("SELECT count(*) FROM ef_material")));
    long applied = count("SELECT count(*) FROM ef_retrieval_log WHERE created_at >= now() - interval '7 days'");
    long cited = count("SELECT count(*) FROM ef_retrieval_log WHERE created_at >= now() - interval '7 days' AND cited");
    out.put("weekApplied", applied);
    out.put("weekCiteRate", applied == 0 ? null : Math.round(cited * 1000.0 / applied) / 1000.0);
    return out;
  }

  public record SearchInput(String query, UUID agentId, KnowledgeScope scope, Integer topK, Double minSimilarity) {}

  /** 검색 테스트 — 에이전트를 고르면 그 턴에서 실제로 붙을 근거를 미리 본다 */
  @PostMapping("/search")
  public Map<String, Object> search(@RequestBody SearchInput in) {
    if (in.query() == null || in.query().isBlank()) {
      throw ApiException.badRequest("질의를 입력하세요");
    }
    long started = System.currentTimeMillis();
    KnowledgeScope scope = in.scope() == null ? KnowledgeScope.empty() : in.scope();
    List<com.hobeoung.edufactory.agent.AgentMemo> agentMemos = List.of();
    if (in.agentId() != null) {
      Agent a = agents.get(in.agentId());
      KnowledgeScope inherited = a.categoryId() == null ? KnowledgeScope.empty()
          : categories.find(a.categoryId()).map(c -> c.scopeWithLabels()).orElse(KnowledgeScope.empty());
      scope = a.knowledgeScope().over(inherited);
      agentMemos = memos.list(a.id(), true);
    }
    if (in.topK() != null || in.minSimilarity() != null) {
      scope = new KnowledgeScope(scope.labelIds(), scope.kinds(), scope.origins(), scope.yearFrom(), scope.yearTo(),
          scope.scoredFirst(), scope.chunkTypes(), in.topK() != null ? in.topK() : scope.topK(),
          in.minSimilarity() != null ? in.minSimilarity() : scope.minSimilarity(), scope.perSource());
    }
    KnowledgeSettings ks = settings.knowledge();
    List<SearchService.Hit> hits = search.search(new SearchService.Query(in.query(), scope.labelIdsOr(List.of()), null,
        scope.chunkTypesOrDefault(), null, 30, false));
    KnowledgeRetriever.Block block = retriever.select(hits, scope, agentMemos, null, ks, in.query());
    Map<UUID, Double> similarity = new LinkedHashMap<>();
    Map<UUID, List<String>> labels = new LinkedHashMap<>();
    for (SearchService.Hit h : hits) {
      similarity.put(h.chunk().id(), h.similarity());
      List<String> ls = new ArrayList<>();
      h.materialLabels().forEach(l -> ls.add(l.group() + "/" + l.name()));
      h.chunk().labels().forEach(l -> ls.add(l.group() + "/" + l.name()));
      labels.put(h.chunk().id(), ls);
    }
    Map<UUID, KnowledgeRetriever.MaterialAttr> attrs = retriever.attrs(block.items().stream()
        .map(RetrievedItem::materialId).filter(java.util.Objects::nonNull).distinct().toList());
    List<Map<String, Object>> out = new ArrayList<>();
    for (RetrievedItem it : block.items()) {
      if (it.pinned()) {
        continue;
      }
      UUID chunkId = UUID.fromString(it.ref().substring("chunk:".length()));
      KnowledgeRetriever.MaterialAttr a = attrs.get(it.materialId());
      Map<String, Object> h = new LinkedHashMap<>();
      h.put("ref", it.ref());
      h.put("origin", it.origin());
      h.put("materialId", it.materialId());
      h.put("materialTitle", it.materialTitle());
      h.put("position", it.position());
      h.put("chunkType", it.chunkType());
      h.put("excerpt", it.excerpt());
      h.put("similarity", similarity.getOrDefault(chunkId, 0.0));
      h.put("score", it.score());
      h.put("difficulty", it.difficulty());
      h.put("labels", labels.getOrDefault(chunkId, List.of()));
      h.put("useCount", a == null ? 0 : a.useCount());
      h.put("citeCount", a == null ? 0 : a.citeCount());
      out.add(h);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("hits", out);
    result.put("excluded", Map.of("belowMin", block.excluded().belowMin(), "perSourceCap", block.excluded().perSourceCap()));
    result.put("tookMs", System.currentTimeMillis() - started);
    result.put("candidates", block.candidates());
    result.put("scope", scope);
    return result;
  }

  public record RecomputeInput(UUID materialId) {}

  @PostMapping("/recompute")
  public Map<String, Object> recompute(@RequestBody(required = false) RecomputeInput in) {
    int proxied = difficulty.recompute(in == null ? null : in.materialId(), true);
    return Map.of("proxied", proxied);
  }

  private long count(String sql) {
    Long v = jdbc.queryForObject(sql, Map.of(), Long.class);
    return v == null ? 0 : v;
  }

  private Map<String, Long> group(String sql) {
    Map<String, Long> out = new LinkedHashMap<>();
    jdbc.query(sql, Map.of(), rs -> {
      out.put(rs.getString("k"), rs.getLong("n"));
    });
    return out;
  }

  /** 미사용 — Conditions 의존을 유지해 패키지 구조를 분명히 한다 */
  @SuppressWarnings("unused")
  private static Conditions none() {
    return Conditions.empty();
  }
}
