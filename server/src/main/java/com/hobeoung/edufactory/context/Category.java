package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import java.util.List;
import java.util.UUID;

/** 카테고리 = 라벨 집합 + L2 컨텍스트 + 새 세션의 기본 조건 + 지식 검색 기본 범위 */
public record Category(UUID id, String name, String description, List<UUID> labelIds, Conditions defaultConditions,
    KnowledgeScope knowledgeScope, int sortOrder, String status, String createdAt, String updatedAt) {

  public Category {
    labelIds = labelIds == null ? List.of() : List.copyOf(labelIds);
    knowledgeScope = knowledgeScope == null ? KnowledgeScope.empty() : knowledgeScope;
  }

  /** 카테고리의 지식 범위에 라벨 집합을 기본값으로 채운 것 */
  public KnowledgeScope scopeWithLabels() {
    if (knowledgeScope.labelIds() != null) {
      return knowledgeScope;
    }
    return new KnowledgeScope(labelIds, knowledgeScope.kinds(), knowledgeScope.origins(), knowledgeScope.yearFrom(),
        knowledgeScope.yearTo(), knowledgeScope.scoredFirst(), knowledgeScope.chunkTypes(), knowledgeScope.topK(),
        knowledgeScope.minSimilarity(), knowledgeScope.perSource());
  }
}
