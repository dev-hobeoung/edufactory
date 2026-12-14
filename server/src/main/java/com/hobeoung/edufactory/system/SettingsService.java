package com.hobeoung.edufactory.system;

import com.hobeoung.edufactory.common.Json;
import com.hobeoung.edufactory.config.EduProperties;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/** 화면에서 바꾸는 설정 (ef_setting 'settings'). 월 예산은 서버 설정이라 읽기 전용 */
@Service
public class SettingsService {

  public static final List<String> MODELS = List.of("claude-opus-5-5", "claude-sonnet-5-5");
  public static final List<String> EFFORTS = List.of("low", "medium", "high", "xhigh");

  /**
   * @param knowledge 지식 검색(RAG)·컨텍스트 상한·메모 설정
   * @param originCiteRates 읽기 전용 — 최근 4주 출처별 인용률 (설정 화면의 가중치 권장값)
   */
  public record Settings(String model, String effort, double similarityWarn, int maxToolCalls,
      double monthlyBudgetUsd, KnowledgeSettings knowledge, Map<String, Double> originCiteRates) {}

  private final NamedParameterJdbcTemplate jdbc;
  private final EduProperties props;

  public SettingsService(NamedParameterJdbcTemplate jdbc, EduProperties props) {
    this.jdbc = jdbc;
    this.props = props;
  }

  public Settings get() {
    List<String> rows = jdbc.queryForList("SELECT value::text FROM ef_setting WHERE key = 'settings'", Map.of(),
        String.class);
    Settings stored = rows.isEmpty() ? null : Json.read(rows.get(0), Settings.class);
    return normalize(stored);
  }

  public KnowledgeSettings knowledge() {
    return get().knowledge();
  }

  public Settings save(Settings in) {
    Settings s = normalize(in);
    jdbc.update("""
        INSERT INTO ef_setting (key, value) VALUES ('settings', CAST(:v AS jsonb))
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
        """, Map.of("v", Json.write(s)));
    return s;
  }

  /** 설정 화면이 보내는 Settings 전체 중 originCiteRates 는 서버가 채운다 */
  public static Settings withCiteRates(Settings s, Map<String, Double> rates) {
    return new Settings(s.model(), s.effort(), s.similarityWarn(), s.maxToolCalls(), s.monthlyBudgetUsd(),
        s.knowledge(), rates == null ? Map.of() : rates);
  }

  private Settings normalize(Settings s) {
    EduProperties.Ai ai = props.ai();
    if (s == null) {
      return new Settings(ai.model(), ai.effort(), 0.92, ai.maxToolCalls(), ai.monthlyBudgetUsd(),
          KnowledgeSettings.defaults(), Map.of());
    }
    return new Settings(MODELS.contains(s.model()) ? s.model() : ai.model(),
        EFFORTS.contains(s.effort()) ? s.effort() : ai.effort(),
        s.similarityWarn() <= 0 || s.similarityWarn() > 1 ? 0.92 : s.similarityWarn(),
        s.maxToolCalls() <= 0 ? ai.maxToolCalls() : Math.min(60, s.maxToolCalls()), ai.monthlyBudgetUsd(),
        s.knowledge() == null ? KnowledgeSettings.defaults() : s.knowledge(), Map.of());
  }
}
