package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Json;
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

/** 컨텍스트(층)와 버전. 활성 버전 하나가 system 프롬프트에 들어간다 */
@Repository
public class ContextRepository {

  public static final String LAYER_COMMON = "COMMON";
  public static final String LAYER_ROLE = "ROLE";
  public static final String LAYER_CATEGORY = "CATEGORY";
  public static final String LAYER_AGENT = "AGENT";
  public static final String STATUS_DRAFT = "DRAFT";
  public static final String STATUS_ACTIVE = "ACTIVE";
  public static final String STATUS_SUPERSEDED = "SUPERSEDED";

  public record ContextRow(UUID id, String layer, String role, UUID categoryId, UUID agentId, String name,
      int activeVersion, String updatedAt) {}

  public record VersionRow(UUID id, UUID contextId, int version, String status, int tokenCount, String changeNote,
      String content, UUID createdBy, String createdAt, String activatedAt) {}

  private static final String CTX = "SELECT id, layer, role, category_id, agent_id, name, active_version, updated_at FROM ef_context";
  private static final String VER = """
      SELECT id, context_id, version, status, token_count, change_note, %s AS content, created_by, created_at, activated_at
      FROM ef_context_version
      """;

  private final NamedParameterJdbcTemplate jdbc;

  public ContextRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  // ---------- 컨텍스트 ----------

  public List<ContextRow> all() {
    return jdbc.query(CTX + " ORDER BY layer, role, name", Map.of(), (rs, i) -> ctx(rs));
  }

  public Optional<ContextRow> find(UUID id) {
    return jdbc.query(CTX + " WHERE id = :id", Map.of("id", id), (rs, i) -> ctx(rs)).stream().findFirst();
  }

  public ContextRow get(UUID id) {
    return find(id).orElseThrow(() -> ApiException.notFound("컨텍스트"));
  }

  public Optional<ContextRow> common() {
    return jdbc.query(CTX + " WHERE layer = 'COMMON'", Map.of(), (rs, i) -> ctx(rs)).stream().findFirst();
  }

  public Optional<ContextRow> role(String role) {
    return jdbc.query(CTX + " WHERE layer = 'ROLE' AND role = :r", Map.of("r", role), (rs, i) -> ctx(rs)).stream()
        .findFirst();
  }

  public Optional<ContextRow> category(UUID categoryId) {
    return jdbc.query(CTX + " WHERE layer = 'CATEGORY' AND category_id = :c", Map.of("c", categoryId),
        (rs, i) -> ctx(rs)).stream().findFirst();
  }

  public Optional<ContextRow> agent(UUID agentId) {
    return jdbc.query(CTX + " WHERE layer = 'AGENT' AND agent_id = :a", Map.of("a", agentId), (rs, i) -> ctx(rs))
        .stream().findFirst();
  }

  public UUID create(String layer, String role, UUID categoryId, UUID agentId, String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("""
        INSERT INTO ef_context (id, layer, role, category_id, agent_id, name) VALUES (:id, :l, :r, :c, :a, :n)
        """, new MapSqlParameterSource().addValue("id", id).addValue("l", layer).addValue("r", role)
        .addValue("c", categoryId).addValue("a", agentId).addValue("n", name));
    return id;
  }

  public void rename(UUID id, String name) {
    jdbc.update("UPDATE ef_context SET name = :n, updated_at = now() WHERE id = :id", Map.of("id", id, "n", name));
  }

  // ---------- 버전 ----------

  public List<VersionRow> versions(UUID contextId, boolean withContent) {
    return jdbc.query(String.format(VER, withContent ? "content" : "NULL") + " WHERE context_id = :c ORDER BY version DESC",
        Map.of("c", contextId), (rs, i) -> ver(rs));
  }

  public Optional<VersionRow> version(UUID contextId, int version) {
    return jdbc.query(String.format(VER, "content") + " WHERE context_id = :c AND version = :v",
        Map.of("c", contextId, "v", version), (rs, i) -> ver(rs)).stream().findFirst();
  }

  /** 활성 버전 본문 (없으면 empty) */
  public Optional<VersionRow> active(UUID contextId) {
    return jdbc.query(String.format(VER, "content") + " WHERE context_id = :c AND status = 'ACTIVE'",
        Map.of("c", contextId), (rs, i) -> ver(rs)).stream().findFirst();
  }

  public Optional<VersionRow> draft(UUID contextId) {
    return jdbc.query(String.format(VER, "content") + " WHERE context_id = :c AND status = 'DRAFT'",
        Map.of("c", contextId), (rs, i) -> ver(rs)).stream().findFirst();
  }

  public int nextVersion(UUID contextId) {
    Integer v = jdbc.queryForObject("SELECT coalesce(max(version), 0) + 1 FROM ef_context_version WHERE context_id = :c",
        Map.of("c", contextId), Integer.class);
    return v == null ? 1 : v;
  }

  public UUID insertVersion(UUID contextId, int version, String content, String changeNote, int tokens, String status,
      Map<String, Object> source, UUID createdBy) {
    UUID id = UUID.randomUUID();
    jdbc.update("""
        INSERT INTO ef_context_version (id, context_id, version, content, change_note, token_count, status, source,
                                        created_by, activated_at)
        VALUES (:id, :c, :v, :t, :n, :tok, :s, CAST(:src AS jsonb), :by, CASE WHEN :s = 'ACTIVE' THEN now() END)
        """, new MapSqlParameterSource().addValue("id", id).addValue("c", contextId).addValue("v", version)
        .addValue("t", content).addValue("n", changeNote).addValue("tok", tokens).addValue("s", status)
        .addValue("src", source == null ? null : Json.write(source)).addValue("by", createdBy));
    if (STATUS_ACTIVE.equals(status)) {
      jdbc.update("UPDATE ef_context SET active_version = :v, updated_at = now() WHERE id = :c",
          Map.of("c", contextId, "v", version));
    }
    return id;
  }

  public void updateDraft(UUID versionId, String content, String changeNote, int tokens) {
    jdbc.update("""
        UPDATE ef_context_version SET content = :t, change_note = coalesce(:n, change_note), token_count = :tok
        WHERE id = :id AND status = 'DRAFT'
        """, new MapSqlParameterSource().addValue("id", versionId).addValue("t", content).addValue("n", changeNote)
        .addValue("tok", tokens));
  }

  /** 활성 전환: 기존 ACTIVE → SUPERSEDED, 대상 → ACTIVE */
  public void activate(UUID contextId, int version) {
    jdbc.update("UPDATE ef_context_version SET status = 'SUPERSEDED' WHERE context_id = :c AND status = 'ACTIVE'",
        Map.of("c", contextId));
    jdbc.update("""
        UPDATE ef_context_version SET status = 'ACTIVE', activated_at = now() WHERE context_id = :c AND version = :v
        """, Map.of("c", contextId, "v", version));
    jdbc.update("UPDATE ef_context SET active_version = :v, updated_at = now() WHERE id = :c",
        Map.of("c", contextId, "v", version));
  }

  public void deleteDraft(UUID contextId) {
    jdbc.update("DELETE FROM ef_context_version WHERE context_id = :c AND status = 'DRAFT'", Map.of("c", contextId));
  }

  private static ContextRow ctx(ResultSet rs) throws SQLException {
    return new ContextRow(Sql.uuid(rs, "id"), rs.getString("layer"), rs.getString("role"),
        Sql.uuid(rs, "category_id"), Sql.uuid(rs, "agent_id"), rs.getString("name"), rs.getInt("active_version"),
        Sql.instant(rs, "updated_at"));
  }

  private static VersionRow ver(ResultSet rs) throws SQLException {
    return new VersionRow(Sql.uuid(rs, "id"), Sql.uuid(rs, "context_id"), rs.getInt("version"),
        rs.getString("status"), rs.getInt("token_count"), rs.getString("change_note"), rs.getString("content"),
        Sql.uuid(rs, "created_by"), Sql.instant(rs, "created_at"), Sql.instant(rs, "activated_at"));
  }
}
