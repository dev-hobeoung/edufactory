package com.hobeoung.edufactory.agent;

import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import java.util.UUID;

/** 에이전트: 제작자(MAKER)/채점자(GRADER). seq 는 생성 순 번호, 이관 에이전트는 0 */
public record Agent(UUID id, int seq, String name, String type, UUID categoryId, KnowledgeScope knowledgeScope,
    String model, String effort, String status, UUID createdBy, String createdAt, String updatedAt) {

  public static final String MAKER = "MAKER";
  public static final String GRADER = "GRADER";

  public Agent {
    knowledgeScope = knowledgeScope == null ? KnowledgeScope.empty() : knowledgeScope;
  }

  public boolean grader() {
    return GRADER.equals(type);
  }

  public boolean migrated() {
    return seq <= 0;
  }
}
