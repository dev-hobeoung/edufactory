package com.hobeoung.edufactory.material;

import com.hobeoung.edufactory.label.LabelRef;
import java.util.List;
import java.util.UUID;

public record MaterialSummary(UUID id, String title, String kind, String description, String sourceType,
    String fileName, Long fileSize, boolean isExam, String status, String statusMessage, String error,
    List<LabelRef> labels, int chunkCount, int embeddedCount, int scoreSetCount, String structuredBy,
    String createdAt, String updatedAt, String origin, Integer examYear, Difficulty difficulty, String difficultyManual,
    boolean excludedFromRetrieval, int retrievalUseCount, int retrievalCiteCount) {

  public static final List<String> ORIGINS = List.of("PAST", "MOCK", "INHOUSE", "EXTERNAL");
  public static final List<String> LEVELS = List.of("HARD", "MEDIUM", "EASY");

  /** 자료 난이도 — level 은 정답률 0.40 / 0.65 경계(수동이면 지정값) */
  public record Difficulty(String level, Double rate, Integer n, String basis) {

    public static Difficulty of(Double rate, Integer n, String basis, String manual) {
      if ("MANUAL".equals(basis) || (basis == null && manual != null)) {
        return manual == null ? null : new Difficulty(manual, null, null, "MANUAL");
      }
      if (basis == null || rate == null) {
        return null;
      }
      String level = rate < 0.40 ? "HARD" : rate > 0.65 ? "EASY" : "MEDIUM";
      return new Difficulty(level, Math.round(rate * 1000) / 1000.0, n, basis);
    }
  }

  public static String origin(String v) {
    return v != null && ORIGINS.contains(v) ? v : null;
  }

  public static String level(String v) {
    return v != null && LEVELS.contains(v) ? v : null;
  }

  public static final List<String> KINDS = List.of("EXAM", "WORKSHEET", "TEXTBOOK", "NOTE", "REFERENCE", "OTHER");

  public static String kind(String v) {
    return v != null && KINDS.contains(v) ? v : "OTHER";
  }
}
