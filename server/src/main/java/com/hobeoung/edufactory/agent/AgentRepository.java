package com.hobeoung.edufactory.agent;

import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Json;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class AgentRepository {

  private static final String SELECT = """
      SELECT id, seq, name, agent_type, category_id, knowledge_scope::text AS ks, model, effort, status, created_by,
             created_at, updated_at FROM ef_agent
      """;

  /** 마지막 세션 요약 (목록 카드용) */
  public record LastSession(UUID id, int sessionNo, String title, Integer documentVersion, String updatedAt) {}

  /** 세션 수·메모 수·비용 (목록·상세) */
  public record Counts(int sessions, int memos, double costUsd) {}

  private final NamedParameterJdbcTemplate jdbc;

  public AgentRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<Agent> list(String status, String q, UUID categoryId, String type) {
    StringBuilder sql = new StringBuilder(SELECT).append(" WHERE true");
    MapSqlParameterSource p = new MapSqlParameterSource();
    if (status != null && !status.isBlank()) {
      sql.append(" AND status = :s");
      p.addValue("s", status);
    }
    if (q != null && !q.isBlank()) {
      sql.append(" AND name ILIKE :q");
      p.addValue("q", "%" + q.strip() + "%");
    }
    if (categoryId != null) {
      sql.append(" AND category_id = :c");
      p.addValue("c", categoryId);
    }
    if (type != null && !type.isBlank()) {
      sql.append(" AND agent_type = :t");
      p.addValue("t", type);
    }
    sql.append(" ORDER BY CASE WHEN seq > 0 THEN 0 ELSE 1 END, seq, created_at");
    return jdbc.query(sql.toString(), p, (rs, i) -> map(rs));
  }

  public Optional<Agent> find(UUID id) {
    return jdbc.query(SELECT + " WHERE id = :id", Map.of("id", id), (rs, i) -> map(rs)).stream().findFirst();
  }

  public Agent get(UUID id) {
    return find(id).orElseThrow(() -> ApiException.notFound("에이전트"));
  }

  public Optional<Agent> findByConversation(UUID conversationId) {
    return jdbc.query(SELECT + " WHERE id = (SELECT agent_id FROM ef_conversation WHERE id = :c)",
        Map.of("c", conversationId), (rs, i) -> map(rs)).stream().findFirst();
  }

  /** 이관 에이전트(seq 0) 중 이름이 같은 것 */
  public Optional<Agent> findMigrated(String name) {
    return jdbc.query(SELECT + " WHERE seq <= 0 AND name = :n", Map.of("n", name), (rs, i) -> map(rs)).stream()
        .findFirst();
  }

  /** 다음 번호 — 동시 생성 대비 트랜잭션 잠금 (호출자가 @Transactional) */
  public int nextSeq() {
    jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtext('ef_agent_seq'))", Map.of(), Object.class);
    Integer v = jdbc.queryForObject("SELECT coalesce(max(seq), 0) + 1 FROM ef_agent WHERE seq > 0", Map.of(),
        Integer.class);
    return v == null ? 1 : v;
  }

  public UUID insert(int seq, String name, String type, UUID categoryId, KnowledgeScope scope, String model,
      String effort, UUID createdBy) {
    UUID id = UUID.randomUUID();
    jdbc.update("""
        INSERT INTO ef_agent (id, seq, name, agent_type, category_id, knowledge_scope, model, effort, created_by)
        VALUES (:id, :seq, :n, :t, :c, CAST(:ks AS jsonb), :m, :e, :by)
        """, new MapSqlParameterSource().addValue("id", id).addValue("seq", seq).addValue("n", name).addValue("t", type)
        .addValue("c", categoryId).addValue("ks", Json.write(scope == null ? KnowledgeScope.empty() : scope))
        .addValue("m", model).addValue("e", effort).addValue("by", createdBy));
    return id;
  }

  public void update(UUID id, String name, KnowledgeScope scope, String model, String effort, String status,
      boolean clearModel) {
    jdbc.update("""
        UPDATE ef_agent SET name = coalesce(:n, name), knowledge_scope = coalesce(CAST(:ks AS jsonb), knowledge_scope),
               model = CASE WHEN :clear THEN NULL ELSE coalesce(:m, model) END,
               effort = CASE WHEN :clear THEN NULL ELSE coalesce(:e, effort) END,
               status = coalesce(:s, status), updated_at = now() WHERE id = :id
        """, new MapSqlParameterSource().addValue("id", id).addValue("n", name)
        .addValue("ks", scope == null ? null : Json.write(scope)).addValue("m", model).addValue("e", effort)
        .addValue("s", status).addValue("clear", clearModel));
  }

  public void delete(UUID id) {
    jdbc.update("DELETE FROM ef_agent WHERE id = :id", Map.of("id", id));
  }

  public Counts counts(UUID agentId) {
    return jdbc.queryForObject("""
        SELECT (SELECT count(*) FROM ef_conversation c WHERE c.agent_id = :a AND NOT c.archived) AS sessions,
               (SELECT count(*) FROM ef_agent_memo m WHERE m.agent_id = :a AND m.status = 'ACTIVE') AS memos,
               (SELECT coalesce(sum(cost_usd), 0) FROM ef_conversation c WHERE c.agent_id = :a) AS cost
        """, Map.of("a", agentId), (rs, i) -> new Counts(rs.getInt("sessions"), rs.getInt("memos"),
        rs.getDouble("cost")));
  }

  public Optional<LastSession> lastSession(UUID agentId) {
    return jdbc.query("""
        SELECT c.id, c.session_no, c.title, c.updated_at, d.current_version
        FROM ef_conversation c LEFT JOIN ef_document d ON d.conversation_id = c.id
        WHERE c.agent_id = :a AND NOT c.archived ORDER BY c.updated_at DESC LIMIT 1
        """, Map.of("a", agentId), (rs, i) -> new LastSession(Sql.uuid(rs, "id"), rs.getInt("session_no"),
        rs.getString("title"), Sql.integer(rs, "current_version"), Sql.instant(rs, "updated_at"))).stream().findFirst();
  }

  public List<UUID> sessionIds(UUID agentId) {
    return jdbc.queryForList("SELECT id FROM ef_conversation WHERE agent_id = :a", Map.of("a", agentId), UUID.class);
  }

  /** 다음 세션 번호 (호출자가 @Transactional) */
  public int nextSessionNo(UUID agentId) {
    jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtext(:k))", Map.of("k", "ef_session_" + agentId),
        Object.class);
    Integer v = jdbc.queryForObject(
        "SELECT coalesce(max(session_no), 0) + 1 FROM ef_conversation WHERE agent_id = :a", Map.of("a", agentId),
        Integer.class);
    return v == null ? 1 : v;
  }

  public void attachSession(UUID conversationId, UUID agentId, int sessionNo) {
    jdbc.update("UPDATE ef_conversation SET agent_id = :a, session_no = :n WHERE id = :c",
        Map.of("c", conversationId, "a", agentId, "n", sessionNo));
  }

  public void saveSnapshot(UUID conversationId, Map<String, Object> snapshot) {
    jdbc.update("UPDATE ef_conversation SET context_snapshot = CAST(:s AS jsonb) WHERE id = :c",
        Map.of("c", conversationId, "s", Json.write(snapshot)));
  }

  private static Agent map(ResultSet rs) throws SQLException {
    return new Agent(Sql.uuid(rs, "id"), rs.getInt("seq"), rs.getString("name"), rs.getString("agent_type"),
        Sql.uuid(rs, "category_id"), Json.read(rs.getString("ks"), KnowledgeScope.class), rs.getString("model"),
        rs.getString("effort"), rs.getString("status"), Sql.uuid(rs, "created_by"), Sql.instant(rs, "created_at"),
        Sql.instant(rs, "updated_at"));
  }
}
