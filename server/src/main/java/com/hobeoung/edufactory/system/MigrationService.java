package com.hobeoung.edufactory.system;

import com.hobeoung.edufactory.agent.Agent;
import com.hobeoung.edufactory.agent.AgentManageService;
import com.hobeoung.edufactory.agent.AgentRepository;
import com.hobeoung.edufactory.common.Json;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.context.Category;
import com.hobeoung.edufactory.context.CategoryRepository;
import com.hobeoung.edufactory.context.CategoryService;
import com.hobeoung.edufactory.context.Conditions;
import com.hobeoung.edufactory.context.ContextRepository;
import com.hobeoung.edufactory.context.ContextService;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import com.hobeoung.edufactory.label.Label;
import com.hobeoung.edufactory.label.LabelService;
import com.hobeoung.edufactory.studio.Prompts;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 개편 이관 (멱등): ① 코드 프롬프트를 L0·L1 시드로 ② 「과목」 라벨마다 카테고리 ③ 에이전트 없는 대화를 ⓪ 이관 에이전트에
 * ④ 자료 출처·연도 추정. 실패해도 기동은 계속한다 (/system/status 의 migration 에 표시).
 */
@Service
public class MigrationService {

  private static final Logger log = LoggerFactory.getLogger(MigrationService.class);
  private static final Pattern YEAR = Pattern.compile("(19|20)\\d{2}");

  private final NamedParameterJdbcTemplate jdbc;
  private final ContextService contexts;
  private final ContextRepository contextRepo;
  private final CategoryRepository categories;
  private final CategoryService categoryService;
  private final AgentRepository agents;
  private final AgentManageService agentService;
  private final LabelService labels;
  private volatile String status = "PENDING";
  private volatile String error;

  public MigrationService(NamedParameterJdbcTemplate jdbc, ContextService contexts, ContextRepository contextRepo,
      CategoryRepository categories, CategoryService categoryService, AgentRepository agents,
      AgentManageService agentService, LabelService labels) {
    this.jdbc = jdbc;
    this.contexts = contexts;
    this.contextRepo = contextRepo;
    this.categories = categories;
    this.categoryService = categoryService;
    this.agents = agents;
    this.agentService = agentService;
    this.labels = labels;
  }

  public String status() {
    return status;
  }

  public String error() {
    return error;
  }

  @EventListener(ApplicationReadyEvent.class)
  @Order(20)
  public void onReady() {
    try {
      run();
      status = "DONE";
    } catch (RuntimeException e) {
      status = "FAILED";
      error = e.getMessage();
      log.error("개편 이관 실패", e);
    }
  }

  public void run() {
    seedContexts();
    Map<UUID, UUID> categoryByLabel = seedCategories();
    migrateConversations(categoryByLabel);
    guessMaterialAttributes();
  }

  /** Prompts.SYSTEM 을 "# 제목" 단위로 나눠 L0(일하는 방식·답변)·L1 제작(나머지)에 */
  void seedContexts() {
    if (contextRepo.common().isPresent() && contextRepo.role(Agent.MAKER).isPresent()
        && contextRepo.role(Agent.GRADER).isPresent()) {
      return;
    }
    Map<String, String> sections = sections(Prompts.SYSTEM);
    StringBuilder common = new StringBuilder(sections.getOrDefault("", "").strip()).append("\n\n");
    StringBuilder maker = new StringBuilder();
    for (Map.Entry<String, String> e : sections.entrySet()) {
      if (e.getKey().isEmpty()) {
        continue;
      }
      String title = e.getKey();
      if (title.startsWith("일하는 방식") || title.startsWith("답변")) {
        common.append("# ").append(title).append('\n').append(e.getValue().strip()).append("\n\n");
      } else {
        maker.append("# ").append(title).append('\n').append(e.getValue().strip()).append("\n\n");
      }
    }
    boolean a = contexts.seed(ContextRepository.LAYER_COMMON, null, "공통 컨텍스트", common.toString());
    boolean b = contexts.seed(ContextRepository.LAYER_ROLE, Agent.MAKER, "제작 컨텍스트", maker.toString());
    boolean c = contexts.seed(ContextRepository.LAYER_ROLE, Agent.GRADER, "채점 컨텍스트", Prompts.GRADER_SEED);
    if (a || b || c) {
      log.info("컨텍스트 시드 생성 common={} maker={} grader={}", a, b, c);
    }
  }

  /** "# 제목" 으로 나눈 절. 첫 제목 전 머리말은 키 "" */
  public static Map<String, String> sections(String text) {
    Map<String, String> out = new java.util.LinkedHashMap<>();
    String key = "";
    StringBuilder body = new StringBuilder();
    for (String line : text.split("\n")) {
      if (line.startsWith("# ")) {
        out.put(key, body.toString());
        key = line.substring(2).strip();
        body = new StringBuilder();
      } else {
        body.append(line).append('\n');
      }
    }
    out.put(key, body.toString());
    return out;
  }

  /** 「과목」 그룹 라벨마다 카테고리(라벨 집합 = 그 라벨 하나). 이미 같은 이름이 있으면 그대로 */
  Map<UUID, UUID> seedCategories() {
    Map<UUID, UUID> byLabel = new HashMap<>();
    for (Label l : labels.list()) {
      if (!"과목".equals(l.group())) {
        continue;
      }
      Category existing = categories.findByName(l.name()).orElse(null);
      if (existing == null) {
        existing = categories.list(true).stream().filter(c -> c.labelIds().equals(List.of(l.id()))).findFirst()
            .orElse(null);
      }
      if (existing == null) {
        UUID id = categories.insert(l.name(), "이관 시 「과목/" + l.name() + "」 라벨로 자동 생성", List.of(l.id()),
            Conditions.empty(), KnowledgeScope.empty());
        existing = categories.get(id);
        log.info("카테고리 자동 생성 {}", l.name());
      }
      categoryService.ensureContext(existing, null);
      byLabel.put(l.id(), existing.id());
    }
    return byLabel;
  }

  /** 에이전트 없는 대화 → 조건의 과목 라벨로 ⓪ 「이관 · 과목」, 없으면 ⓪ 「이관 · 미분류」 */
  void migrateConversations(Map<UUID, UUID> categoryByLabel) {
    List<Map<String, Object>> rows = jdbc.queryForList(
        "SELECT id, conditions::text AS c FROM ef_conversation WHERE agent_id IS NULL ORDER BY created_at", Map.of());
    if (rows.isEmpty()) {
      return;
    }
    Map<UUID, String> labelNames = new HashMap<>();
    labels.list().forEach(l -> labelNames.put(l.id(), l.name()));
    int moved = 0;
    for (Map<String, Object> row : rows) {
      UUID id = (UUID) row.get("id");
      Conditions c = Json.read(String.valueOf(row.get("c")), Conditions.class);
      UUID categoryId = null;
      String name = AgentManageService.UNCLASSIFIED;
      for (UUID labelId : c.labelIds()) {
        if (categoryByLabel.containsKey(labelId)) {
          categoryId = categoryByLabel.get(labelId);
          name = "이관 · " + labelNames.getOrDefault(labelId, "과목");
          break;
        }
      }
      Agent agent = agentService.migrationAgent(name, categoryId);
      agents.attachSession(id, agent.id(), agents.nextSessionNo(agent.id()));
      moved++;
    }
    log.info("대화 {}건을 이관 에이전트에 붙임", moved);
  }

  /** 출처: 라벨 「유형/기출·모의」 → PAST/MOCK, 시험 자료+성적 → INHOUSE. 연도: 제목·파일명의 4자리 */
  void guessMaterialAttributes() {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        SELECT m.id, m.title, m.file_name, m.is_exam,
               (SELECT count(*) FROM ef_score_set s WHERE s.material_id = m.id) AS sets,
               array_to_string(array(SELECT l.name FROM ef_material_label ml JOIN ef_label l ON l.id = ml.label_id
                                     WHERE ml.material_id = m.id AND l.group_name = '유형'), ',') AS types
        FROM ef_material m WHERE m.origin IS NULL OR m.exam_year IS NULL
        """, Map.of());
    for (Map<String, Object> r : rows) {
      String types = String.valueOf(r.getOrDefault("types", ""));
      String origin = types.contains("기출") ? "PAST" : types.contains("모의") ? "MOCK"
          : Boolean.TRUE.equals(r.get("is_exam")) && ((Number) r.get("sets")).intValue() > 0 ? "INHOUSE" : null;
      Integer year = year(String.valueOf(r.get("title")) + " " + r.get("file_name"));
      if (origin == null && year == null) {
        continue;
      }
      jdbc.update("""
          UPDATE ef_material SET origin = coalesce(origin, :o), exam_year = coalesce(exam_year, :y) WHERE id = :id
          """, new MapSqlParameterSource().addValue("id", r.get("id")).addValue("o", origin).addValue("y", year));
    }
  }

  static Integer year(String text) {
    if (text == null) {
      return null;
    }
    Matcher m = YEAR.matcher(text);
    Integer found = null;
    while (m.find()) {
      int y = Integer.parseInt(m.group());
      if (y >= 1990 && y <= 2100) {
        found = y;
      }
    }
    return found;
  }

  /** 미사용 보조 — 문자열 정리 규약 유지 */
  @SuppressWarnings("unused")
  private static String clean(String s) {
    return Sql.str(s);
  }

  List<String> pending() {
    return new ArrayList<>();
  }
}
