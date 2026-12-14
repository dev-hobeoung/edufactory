package com.hobeoung.edufactory.agent;

import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Sql;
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
public class AgentMemoRepository {

  private static final String SELECT = """
      SELECT m.id, m.agent_id, m.session_id, c.session_no, m.kind, m.content, m.token_count, m.pinned, m.status,
             m.imported_from, m.created_at, m.updated_at
      FROM ef_agent_memo m LEFT JOIN ef_conversation c ON c.id = m.session_id
      """;

  private final NamedParameterJdbcTemplate jdbc;

  public AgentMemoRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** 고정 먼저, 최신순 */
  public List<AgentMemo> list(UUID agentId, boolean activeOnly) {
    return jdbc.query(SELECT + " WHERE m.agent_id = :a" + (activeOnly ? " AND m.status = 'ACTIVE'" : "")
        + " ORDER BY m.pinned DESC, m.created_at DESC", Map.of("a", agentId), (rs, i) -> map(rs));
  }

  public Optional<AgentMemo> find(UUID id) {
    return jdbc.query(SELECT + " WHERE m.id = :id", Map.of("id", id), (rs, i) -> map(rs)).stream().findFirst();
  }

  public AgentMemo get(UUID id) {
    return find(id).orElseThrow(() -> ApiException.notFound("메모"));
  }

  public UUID upsertSessionSummary(UUID agentId, UUID sessionId, String content, int tokens) {
    UUID id = UUID.randomUUID();
    jdbc.update("""
        INSERT INTO ef_agent_memo (id, agent_id, session_id, kind, content, token_count)
        VALUES (:id, :a, :s, 'SESSION_SUMMARY', :c, :t)
        ON CONFLICT (agent_id, session_id) WHERE kind = 'SESSION_SUMMARY'
        DO UPDATE SET content = EXCLUDED.content, token_count = EXCLUDED.token_count, status = 'ACTIVE', updated_at = now()
        """, new MapSqlParameterSource().addValue("id", id).addValue("a", agentId).addValue("s", sessionId)
        .addValue("c", content).addValue("t", tokens));
    return id;
  }

  public UUID insert(UUID agentId, String kind, String content, int tokens, boolean pinned, UUID importedFrom) {
    UUID id = UUID.randomUUID();
    jdbc.update("""
        INSERT INTO ef_agent_memo (id, agent_id, kind, content, token_count, pinned, imported_from)
        VALUES (:id, :a, :k, :c, :t, :p, :f)
        """, new MapSqlParameterSource().addValue("id", id).addValue("a", agentId).addValue("k", kind)
        .addValue("c", content).addValue("t", tokens).addValue("p", pinned).addValue("f", importedFrom));
    return id;
  }

  public void update(UUID id, String content, Integer tokens, Boolean pinned, String status) {
    jdbc.update("""
        UPDATE ef_agent_memo SET content = coalesce(:c, content), token_count = coalesce(:t, token_count),
               pinned = coalesce(:p, pinned), status = coalesce(:s, status), updated_at = now() WHERE id = :id
        """, new MapSqlParameterSource().addValue("id", id).addValue("c", content).addValue("t", tokens)
        .addValue("p", pinned).addValue("s", status));
  }

  public void delete(UUID id) {
    jdbc.update("DELETE FROM ef_agent_memo WHERE id = :id", Map.of("id", id));
  }

  private static AgentMemo map(ResultSet rs) throws SQLException {
    return new AgentMemo(Sql.uuid(rs, "id"), Sql.uuid(rs, "agent_id"), Sql.uuid(rs, "session_id"),
        Sql.integer(rs, "session_no"), rs.getString("kind"), rs.getString("content"), rs.getInt("token_count"),
        rs.getBoolean("pinned"), rs.getString("status"), Sql.uuid(rs, "imported_from"), Sql.instant(rs, "created_at"),
        Sql.instant(rs, "updated_at"));
  }
}
