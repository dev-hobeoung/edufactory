package com.hobeoung.edufactory.insight;

import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.context.CategoryRepository;
import com.hobeoung.edufactory.exam.ScoreService;
import com.hobeoung.edufactory.material.SearchService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 데이터 탐색 — 성적 통계를 라벨·정답률 축으로 (도구 find_items_by_stats 와 같은 질의) */
@RestController
@RequestMapping("/insights")
public class InsightsController {

  private final NamedParameterJdbcTemplate jdbc;
  private final SearchService search;
  private final CategoryRepository categories;
  private final ScoreService scores;

  public InsightsController(NamedParameterJdbcTemplate jdbc, SearchService search, CategoryRepository categories,
      ScoreService scores) {
    this.jdbc = jdbc;
    this.search = search;
    this.categories = categories;
    this.scores = scores;
  }

  /** 라벨별 평균 정답률 (성적 있는 문항 기준) */
  @GetMapping("/labels")
  public List<Map<String, Object>> labels(@RequestParam(required = false) String labelIds,
      @RequestParam(required = false) UUID categoryId, @RequestParam(required = false) Integer yearFrom,
      @RequestParam(required = false) Integer yearTo) {
    StringBuilder where = new StringBuilder(" WHERE true");
    MapSqlParameterSource p = new MapSqlParameterSource();
    scope(where, p, labelIds, categoryId, yearFrom, yearTo);
    List<Map<String, Object>> out = new ArrayList<>();
    jdbc.query("""
        SELECT l.id, l.group_name, l.name, l.color, count(DISTINCT c.id) AS items, sum(st.n) AS n,
               sum(st.avg_rate * st.n) / nullif(sum(st.n), 0) AS avg_rate,
               percentile_cont(0.25) WITHIN GROUP (ORDER BY st.avg_rate) AS p25,
               percentile_cont(0.75) WITHIN GROUP (ORDER BY st.avg_rate) AS p75
        FROM ef_item_stat st JOIN ef_chunk c ON c.id = st.chunk_id JOIN ef_material m ON m.id = c.material_id
        JOIN ef_label l ON (l.id IN (SELECT label_id FROM ef_chunk_label cl WHERE cl.chunk_id = c.id)
                         OR l.id IN (SELECT label_id FROM ef_material_label ml WHERE ml.material_id = m.id))
        """ + where + " GROUP BY l.id, l.group_name, l.name, l.color ORDER BY avg_rate NULLS LAST", p, rs -> {
      Map<String, Object> row = new LinkedHashMap<>();
      Map<String, Object> label = new LinkedHashMap<>();
      label.put("id", Sql.uuid(rs, "id"));
      label.put("group", rs.getString("group_name"));
      label.put("name", rs.getString("name"));
      label.put("color", rs.getString("color"));
      row.put("label", label);
      row.put("itemCount", rs.getInt("items"));
      row.put("n", rs.getLong("n"));
      row.put("avgRate", round(Sql.dbl(rs, "avg_rate")));
      row.put("p25", round(Sql.dbl(rs, "p25")));
      row.put("p75", round(Sql.dbl(rs, "p75")));
      out.add(row);
    });
    return out;
  }

  /** 정답률 구간·변별도로 문항 찾기 */
  @GetMapping("/items")
  public List<Map<String, Object>> items(@RequestParam(required = false) String labelIds,
      @RequestParam(required = false) UUID categoryId, @RequestParam(required = false) Integer yearFrom,
      @RequestParam(required = false) Integer yearTo, @RequestParam(required = false) Double rateMin,
      @RequestParam(required = false) Double rateMax, @RequestParam(required = false) Double minDiscrimination,
      @RequestParam(defaultValue = "5") int minN, @RequestParam(defaultValue = "discrimination_desc") String sort,
      @RequestParam(defaultValue = "50") int limit) {
    StringBuilder where = new StringBuilder(" WHERE c.chunk_type = 'QUESTION' AND st.n >= :minN");
    MapSqlParameterSource p = new MapSqlParameterSource().addValue("minN", minN)
        .addValue("limit", Math.max(1, Math.min(200, limit)));
    if (rateMin != null) {
      where.append(" AND st.avg_rate >= :rmin");
      p.addValue("rmin", rateMin);
    }
    if (rateMax != null) {
      where.append(" AND st.avg_rate <= :rmax");
      p.addValue("rmax", rateMax);
    }
    if (minDiscrimination != null) {
      where.append(" AND (st.stat->>'discrimination')::float >= :dmin");
      p.addValue("dmin", minDiscrimination);
    }
    scope(where, p, labelIds, categoryId, yearFrom, yearTo);
    String order = switch (sort) {
      case "rate_asc" -> "st.avg_rate ASC";
      case "rate_desc" -> "st.avg_rate DESC";
      default -> "coalesce((st.stat->>'discrimination')::float, -1) DESC";
    };
    List<Map<String, Object>> out = new ArrayList<>();
    jdbc.query("""
        SELECT c.id, c.material_id, m.title, c.item_no, c.question_type, coalesce(nullif(c.score, 0), 1) AS max_score,
               c.content, st.n, st.avg_rate, (st.stat->>'fullRate')::float AS full_rate,
               (st.stat->>'discrimination')::float AS disc
        FROM ef_chunk c JOIN ef_item_stat st ON st.chunk_id = c.id JOIN ef_material m ON m.id = c.material_id
        """ + where + " ORDER BY " + order + " LIMIT :limit", p, rs -> {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("materialId", Sql.uuid(rs, "material_id"));
      row.put("materialTitle", rs.getString("title"));
      row.put("chunkId", Sql.uuid(rs, "id"));
      row.put("itemNo", rs.getString("item_no"));
      row.put("questionType", rs.getString("question_type"));
      row.put("maxScore", rs.getDouble("max_score"));
      row.put("avgRate", round(Sql.dbl(rs, "avg_rate")));
      row.put("fullRate", round(Sql.dbl(rs, "full_rate")));
      row.put("discrimination", round(Sql.dbl(rs, "disc")));
      int n = rs.getInt("n");
      row.put("n", n);
      row.put("preview", SearchService.preview(rs.getString("content"), 120));
      row.put("smallSample", n < 30);
      out.add(row);
    });
    return out;
  }

  @GetMapping("/exams")
  public List<Map<String, Object>> exams() {
    return scores.exams();
  }

  @GetMapping("/exams/{materialId}")
  public Map<String, Object> exam(@PathVariable UUID materialId) {
    return scores.exam(materialId);
  }

  /** 라벨(그룹 OR·그룹 간 AND) · 카테고리 라벨 집합 · 연도 범위 */
  private void scope(StringBuilder where, MapSqlParameterSource p, String labelIds, UUID categoryId, Integer yearFrom,
      Integer yearTo) {
    List<UUID> ids = new ArrayList<>(uuids(labelIds));
    if (categoryId != null) {
      categories.find(categoryId).ifPresent(c -> ids.addAll(c.labelIds()));
    }
    search.appendLabelFilter(where, p, ids);
    if (yearFrom != null) {
      where.append(" AND (m.exam_year IS NULL OR m.exam_year >= :yf)");
      p.addValue("yf", yearFrom);
    }
    if (yearTo != null) {
      where.append(" AND (m.exam_year IS NULL OR m.exam_year <= :yt)");
      p.addValue("yt", yearTo);
    }
  }

  static List<UUID> uuids(String csv) {
    List<UUID> out = new ArrayList<>();
    if (csv == null || csv.isBlank()) {
      return out;
    }
    for (String s : csv.split(",")) {
      try {
        out.add(UUID.fromString(s.strip()));
      } catch (IllegalArgumentException ignored) {
        // 잘못된 id 는 건너뛴다
      }
    }
    return out;
  }

  private static Double round(Double v) {
    return v == null ? null : Math.round(v * 1000) / 1000.0;
  }
}
