package com.hobeoung.edufactory.knowledge;

import java.util.UUID;

/** 요청 전에 붙인 근거 지식 한 건 (화면 pill · 턴 기록 · 로그) */
public record RetrievedItem(String ref, String origin, UUID materialId, String materialTitle, String position,
    String chunkType, Difficulty difficulty, double score, boolean pinned, String excerpt) {

  public record Difficulty(String level, Double rate, Integer n, String basis) {

    public static Difficulty of(Double rate, Integer n, String basis, double hardBelow, double easyAbove) {
      if (rate == null) {
        return basis == null ? null : new Difficulty(null, null, n, basis);
      }
      return new Difficulty(level(rate, hardBelow, easyAbove), Math.round(rate * 1000) / 1000.0, n, basis);
    }

    public static String level(double rate, double hardBelow, double easyAbove) {
      return rate < hardBelow ? "HARD" : rate > easyAbove ? "EASY" : "MEDIUM";
    }

    /** 모델·화면에 보여 줄 짧은 글 */
    public String describe() {
      String lv = level == null ? null : switch (level) {
        case "HARD" -> "어려움";
        case "EASY" -> "쉬움";
        default -> "보통";
      };
      String how = basis == null ? "" : switch (basis) {
        case "MEASURED" -> "실측 " + pct() + (n == null ? "" : " n=" + n);
        case "PROXY" -> "추정 " + pct();
        case "MANUAL" -> "수동";
        default -> pct();
      };
      return lv == null ? how : how.isEmpty() ? lv : lv + " · " + how;
    }

    private String pct() {
      return rate == null ? "" : Math.round(rate * 100) + "%";
    }
  }
}
