package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Json;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class CategoryRepository {

  private static final String SELECT = """
      SELECT id, name, description, label_ids, default_conditions::text AS dc, knowledge_scope::text AS ks,
             sort_order, status, created_at, updated_at FROM ef_category
      """;

  private final NamedParameterJdbcTemplate jdbc;

  public CategoryRepository(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<Category> list(boolean includeArchived) {
    return jdbc.query(SELECT + (includeArchived ? "" : " WHERE status = 'ACTIVE'") + " ORDER BY sort_order, created_at",
        Map.of(), (rs, i) -> map(rs));
  }

  public Optional<Category> find(UUID id) {
    return jdbc.query(SELECT + " WHERE id = :id", Map.of("id", id), (rs, i) -> map(rs)).stream().findFirst();
  }

  public Category get(UUID id) {
    return find(id).orElseThrow(() -> ApiException.notFound("카테고리"));
  }

  public Optional<Category> findByName(String name) {
    return jdbc.query(SELECT + " WHERE name = :n", Map.of("n", name), (rs, i) -> map(rs)).stream().findFirst();
  }

  public UUID insert(String name, String description, List<UUID> labelIds, Conditions defaults, KnowledgeScope scope) {
    UUID id = UUID.randomUUID();
    jdbc.update("""
        INSERT INTO ef_category (id, name, description, label_ids, default_conditions, knowledge_scope)
        VALUES (:id, :n, :d, :l, CAST(:dc AS jsonb), CAST(:ks AS jsonb))
        """, new MapSqlParameterSource().addValue("id", id).addValue("n", name).addValue("d", description)
        .addValue("l", labelIds.toArray(new UUID[0]))
        .addValue("dc", Json.write(defaults == null ? Conditions.empty() : defaults))
        .addValue("ks", Json.write(scope == null ? KnowledgeScope.empty() : scope)));
    return id;
  }

  public void update(UUID id, String name, String description, List<UUID> labelIds, Conditions defaults,
      KnowledgeScope scope, String status) {
    jdbc.update("""
        UPDATE ef_category SET name = coalesce(:n, name), description = coalesce(:d, description),
               label_ids = coalesce(:l, label_ids),
               default_conditions = coalesce(CAST(:dc AS jsonb), default_conditions),
               knowledge_scope = coalesce(CAST(:ks AS jsonb), knowledge_scope),
               status = coalesce(:s, status), updated_at = now() WHERE id = :id
        """, new MapSqlParameterSource().addValue("id", id).addValue("n", name).addValue("d", description)
        .addValue("l", labelIds == null ? null : labelIds.toArray(new UUID[0]))
        .addValue("dc", defaults == null ? null : Json.write(defaults))
        .addValue("ks", scope == null ? null : Json.write(scope)).addValue("s", status));
  }

  public void delete(UUID id) {
    jdbc.update("DELETE FROM ef_category WHERE id = :id", Map.of("id", id));
  }

  public int agentCount(UUID categoryId) {
    Integer n = jdbc.queryForObject("SELECT count(*) FROM ef_agent WHERE category_id = :c AND status = 'ACTIVE'",
        Map.of("c", categoryId), Integer.class);
    return n == null ? 0 : n;
  }

  private static Category map(ResultSet rs) throws SQLException {
    return new Category(Sql.uuid(rs, "id"), rs.getString("name"), rs.getString("description"),
        uuids(rs.getArray("label_ids")), Json.read(rs.getString("dc"), Conditions.class),
        Json.read(rs.getString("ks"), KnowledgeScope.class), rs.getInt("sort_order"), rs.getString("status"),
        Sql.instant(rs, "created_at"), Sql.instant(rs, "updated_at"));
  }

  static List<UUID> uuids(Array array) throws SQLException {
    List<UUID> out = new ArrayList<>();
    if (array == null) {
      return out;
    }
    Object[] values = (Object[]) array.getArray();
    for (Object v : values) {
      if (v instanceof UUID u) {
        out.add(u);
      } else if (v != null) {
        out.add(UUID.fromString(v.toString()));
      }
    }
    return out;
  }
}
