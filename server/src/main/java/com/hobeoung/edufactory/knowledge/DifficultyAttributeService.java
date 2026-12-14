package com.hobeoung.edufactory.knowledge;

import com.hobeoung.edufactory.document.DocumentVersion;
import com.hobeoung.edufactory.document.ItemAnalyzer;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 난이도 속성. 실측(MEASURED) = ef_item_stat 의 정답률, 추정(PROXY) = 성적 없는 청크를 저장된 벡터로 성적 있는 문항 kNN
 * (Voyage 호출 없음), 수동(MANUAL) = 자료 단위 지정. 자료 값은 문항 배점 가중 평균.
 */
@Service
public class DifficultyAttributeService {

  private static final Logger log = LoggerFactory.getLogger(DifficultyAttributeService.class);
  private static final int PROXY_BATCH = 400;

  private final NamedParameterJdbcTemplate jdbc;
  private final ItemAnalyzer analyzer;

  public DifficultyAttributeService(NamedParameterJdbcTemplate jdbc, ItemAnalyzer analyzer) {
    this.jdbc = jdbc;
    this.analyzer = analyzer;
  }

  @EventListener(ApplicationReadyEvent.class)
  public void onReady() {
    try {
      recompute(null, false);
    } catch (RuntimeException e) {
      log.warn("난이도 속성 초기 계산 실패", e);
    }
  }

  /** 성적 통계가 다시 계산되면 그 자료만 바로 */
  @org.springframework.transaction.event.TransactionalEventListener(
      phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onStats(com.hobeoung.edufactory.material.MaterialEvents.StatsRecomputed e) {
    recomputeQuietly(e.materialId());
  }

  @org.springframework.transaction.event.TransactionalEventListener(
      phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onAttributes(com.hobeoung.edufactory.material.MaterialEvents.AttributesChanged e) {
    recomputeQuietly(e.materialId());
  }

  private void recomputeQuietly(UUID materialId) {
    try {
      recompute(materialId, false);
    } catch (RuntimeException ex) {
      log.warn("난이도 속성 재계산 실패 material={}", materialId, ex);
    }
  }

  /** 야간 04:10 (성적 통계는 저장 때 바로 계산되므로 추정값만 다시 돈다) */
  @Scheduled(cron = "0 10 4 * * *", zone = "Asia/Seoul")
  public void nightly() {
    recompute(null, true);
  }

  /** @param materialId null 이면 전체 · @param force 추정값도 모두 다시 */
  public synchronized int recompute(UUID materialId, boolean force) {
    MapSqlParameterSource p = new MapSqlParameterSource().addValue("m", materialId);
    String mat = materialId == null ? "" : " AND c.material_id = :m";
    // 1) 실측
    jdbc.update("""
        UPDATE ef_chunk c SET difficulty_rate = st.avg_rate, difficulty_basis = 'MEASURED', difficulty_updated_at = now()
        FROM ef_item_stat st WHERE st.chunk_id = c.id
          AND (c.difficulty_basis IS DISTINCT FROM 'MEASURED' OR c.difficulty_rate IS DISTINCT FROM st.avg_rate)
        """ + mat, p);
    jdbc.update("""
        UPDATE ef_chunk c SET difficulty_rate = NULL, difficulty_basis = NULL, difficulty_updated_at = now()
        WHERE c.difficulty_basis = 'MEASURED' AND NOT EXISTS (SELECT 1 FROM ef_item_stat st WHERE st.chunk_id = c.id)
        """ + mat, p);
    // 2) 추정 — 성적 있는 문항이 하나라도 있을 때만 의미가 있다
    int proxied = 0;
    Long scored = jdbc.queryForObject("SELECT count(*) FROM ef_item_stat", Map.of(), Long.class);
    if (scored != null && scored > 0) {
      List<UUID> ids = jdbc.queryForList("""
          SELECT c.id FROM ef_chunk c
          WHERE c.embedding IS NOT NULL AND c.chunk_type IN ('QUESTION', 'PASSAGE', 'CONCEPT')
            AND NOT EXISTS (SELECT 1 FROM ef_item_stat st WHERE st.chunk_id = c.id)
            AND (:force OR c.difficulty_updated_at IS NULL OR c.difficulty_updated_at < c.updated_at)
          """ + mat + " ORDER BY c.updated_at DESC LIMIT " + PROXY_BATCH, p.addValue("force", force), UUID.class);
      for (UUID id : ids) {
        try {
          proxy(id);
          proxied++;
        } catch (RuntimeException e) {
          log.debug("추정 난이도 실패 chunk={}", id, e);
        }
      }
    }
    // 3) 자료 집계
    jdbc.update("""
        UPDATE ef_material m SET difficulty_rate = s.rate, difficulty_n = s.n,
               difficulty_basis = CASE WHEN s.basis IS NOT NULL THEN s.basis
                                       WHEN m.difficulty_manual IS NOT NULL THEN 'MANUAL' END
        FROM (
          SELECT c.material_id,
                 CASE WHEN count(*) FILTER (WHERE c.difficulty_basis = 'MEASURED') > 0
                      THEN sum(c.difficulty_rate * coalesce(nullif(c.score, 0), 1)) FILTER (WHERE c.difficulty_basis = 'MEASURED')
                           / sum(coalesce(nullif(c.score, 0), 1)) FILTER (WHERE c.difficulty_basis = 'MEASURED')
                      WHEN count(*) FILTER (WHERE c.difficulty_basis = 'PROXY') > 0
                      THEN avg(c.difficulty_rate) FILTER (WHERE c.difficulty_basis = 'PROXY') END AS rate,
                 min(st.n) FILTER (WHERE c.difficulty_basis = 'MEASURED') AS n,
                 CASE WHEN count(*) FILTER (WHERE c.difficulty_basis = 'MEASURED') > 0 THEN 'MEASURED'
                      WHEN count(*) FILTER (WHERE c.difficulty_basis = 'PROXY') > 0 THEN 'PROXY' END AS basis
          FROM ef_chunk c LEFT JOIN ef_item_stat st ON st.chunk_id = c.id
          """ + (materialId == null ? "" : " WHERE c.material_id = :m") + """
          GROUP BY c.material_id) s
        WHERE s.material_id = m.id
        """, p);
    jdbc.update("""
        UPDATE ef_material m SET difficulty_basis = 'MANUAL', difficulty_rate = NULL, difficulty_n = NULL
        WHERE m.difficulty_manual IS NOT NULL AND m.difficulty_basis IS NULL
        """ + (materialId == null ? "" : " AND m.id = :m"), p);
    jdbc.update("""
        UPDATE ef_material m SET difficulty_basis = NULL WHERE m.difficulty_basis = 'MANUAL' AND m.difficulty_manual IS NULL
        """ + (materialId == null ? "" : " AND m.id = :m"), p);
    return proxied;
  }

  private void proxy(UUID chunkId) {
    List<Map<String, Object>> rows = jdbc.queryForList(
        "SELECT embedding::text AS v, material_id FROM ef_chunk WHERE id = :id", Map.of("id", chunkId));
    if (rows.isEmpty() || rows.get(0).get("v") == null) {
      return;
    }
    float[] vector = parse(String.valueOf(rows.get(0).get("v")));
    UUID materialId = (UUID) rows.get(0).get("material_id");
    DocumentVersion.ItemPrediction pred = analyzer.predictVector(chunkId.toString(), vector, materialId);
    boolean ok = pred.expectedRate() != null && ("HIGH".equals(pred.confidence()) || "MEDIUM".equals(pred.confidence()));
    jdbc.update("""
        UPDATE ef_chunk SET difficulty_rate = :r, difficulty_basis = :b, difficulty_updated_at = now() WHERE id = :id
        """, new MapSqlParameterSource().addValue("id", chunkId).addValue("r", ok ? pred.expectedRate() : null)
        .addValue("b", ok ? "PROXY" : null));
  }

  static float[] parse(String pg) {
    String s = pg.strip();
    if (s.startsWith("[")) {
      s = s.substring(1, s.length() - 1);
    }
    if (s.isBlank()) {
      return new float[0];
    }
    String[] parts = s.split(",");
    float[] v = new float[parts.length];
    for (int i = 0; i < parts.length; i++) {
      v[i] = Float.parseFloat(parts[i].strip());
    }
    return v;
  }
}
