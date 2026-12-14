package com.hobeoung.edufactory.knowledge;

import java.util.List;
import java.util.UUID;

/**
 * 지식 검색 범위. 카테고리가 기본값을 갖고 에이전트가 그 위에 덮어쓴다 — null 인 필드는 "상속".
 */
public record KnowledgeScope(List<UUID> labelIds, List<String> kinds, List<String> origins, Integer yearFrom,
    Integer yearTo, Boolean scoredFirst, List<String> chunkTypes, Integer topK, Double minSimilarity,
    Integer perSource) {

  public static final List<String> ORIGINS = List.of("PAST", "MOCK", "INHOUSE", "EXTERNAL");
  public static final List<String> DEFAULT_CHUNK_TYPES = List.of("QUESTION", "PASSAGE", "CONCEPT", "EXPLANATION");

  public static KnowledgeScope empty() {
    return new KnowledgeScope(null, null, null, null, null, null, null, null, null, null);
  }

  /** 이 범위(에이전트)를 base(카테고리) 위에 덮어쓴 결과 */
  public KnowledgeScope over(KnowledgeScope base) {
    if (base == null) {
      return this;
    }
    return new KnowledgeScope(
        labelIds != null ? labelIds : base.labelIds(),
        kinds != null ? kinds : base.kinds(),
        origins != null ? origins : base.origins(),
        yearFrom != null ? yearFrom : base.yearFrom(),
        yearTo != null ? yearTo : base.yearTo(),
        scoredFirst != null ? scoredFirst : base.scoredFirst(),
        chunkTypes != null ? chunkTypes : base.chunkTypes(),
        topK != null ? topK : base.topK(),
        minSimilarity != null ? minSimilarity : base.minSimilarity(),
        perSource != null ? perSource : base.perSource());
  }

  public List<UUID> labelIdsOr(List<UUID> fallback) {
    return labelIds == null ? fallback : labelIds;
  }

  public List<String> chunkTypesOrDefault() {
    return chunkTypes == null || chunkTypes.isEmpty() ? DEFAULT_CHUNK_TYPES : chunkTypes;
  }

  public int topKOr(int fallback) {
    return topK == null || topK <= 0 ? fallback : Math.min(20, topK);
  }

  public double minSimilarityOr(double fallback) {
    return minSimilarity == null || minSimilarity <= 0 ? fallback : Math.min(1, minSimilarity);
  }

  public int perSourceOr(int fallback) {
    return perSource == null || perSource <= 0 ? fallback : perSource;
  }

  public boolean scoredFirstOr(boolean fallback) {
    return scoredFirst == null ? fallback : scoredFirst;
  }

  /** 자료가 이 범위 안인지 (종류·출처·연도) */
  public boolean accepts(String kind, String origin, Integer year) {
    if (kinds != null && !kinds.isEmpty() && (kind == null || !kinds.contains(kind))) {
      return false;
    }
    if (origins != null && !origins.isEmpty() && origin != null && !origins.contains(origin)) {
      return false;
    }
    if (year != null) {
      if (yearFrom != null && year < yearFrom) {
        return false;
      }
      if (yearTo != null && year > yearTo) {
        return false;
      }
    }
    return true;
  }
}
