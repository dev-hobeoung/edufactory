package com.hobeoung.edufactory.system;

import java.util.LinkedHashMap;
import java.util.Map;

/** 지식 검색(RAG)·컨텍스트 상한·메모 설정 (ef_setting 'settings' 안의 knowledge) */
public record KnowledgeSettings(boolean enabled, int topK, double minSimilarity, int perSource, int blockTokenCap,
    Map<String, Double> originWeights, boolean memoAutoSummary, ContextCaps contextCaps, DifficultyBands difficultyBands) {

  public record ContextCaps(int l0l1, int l2, int l3memo) {
    public ContextCaps {
      l0l1 = l0l1 <= 0 ? 6000 : l0l1;
      l2 = l2 <= 0 ? 4000 : l2;
      l3memo = l3memo <= 0 ? 3000 : l3memo;
    }
  }

  public record DifficultyBands(double hardBelow, double easyAbove) {
    public DifficultyBands {
      hardBelow = hardBelow <= 0 || hardBelow >= 1 ? 0.40 : hardBelow;
      easyAbove = easyAbove <= 0 || easyAbove >= 1 || easyAbove <= hardBelow ? 0.65 : easyAbove;
    }
  }

  public KnowledgeSettings {
    topK = topK <= 0 ? 8 : Math.min(20, topK);
    minSimilarity = minSimilarity <= 0 || minSimilarity > 1 ? 0.45 : minSimilarity;
    perSource = perSource <= 0 ? 3 : perSource;
    blockTokenCap = blockTokenCap <= 0 ? 4000 : blockTokenCap;
    Map<String, Double> w = new LinkedHashMap<>(defaultWeights());
    if (originWeights != null) {
      originWeights.forEach((k, v) -> {
        if (v != null && v > 0) {
          w.put(k, v);
        }
      });
    }
    originWeights = Map.copyOf(w);
    contextCaps = contextCaps == null ? new ContextCaps(0, 0, 0) : contextCaps;
    difficultyBands = difficultyBands == null ? new DifficultyBands(0, 0) : difficultyBands;
  }

  public static KnowledgeSettings defaults() {
    return new KnowledgeSettings(false, 8, 0.45, 3, 4000, null, true, null, null);
  }

  static Map<String, Double> defaultWeights() {
    Map<String, Double> w = new LinkedHashMap<>();
    w.put("PAST", 1.0);
    w.put("INHOUSE", 1.0);
    w.put("MOCK", 0.9);
    w.put("EXTERNAL", 0.5);
    w.put("NONE", 0.8);
    return w;
  }

  public double weight(String origin) {
    return originWeights.getOrDefault(origin == null ? "NONE" : origin, 0.8);
  }
}
