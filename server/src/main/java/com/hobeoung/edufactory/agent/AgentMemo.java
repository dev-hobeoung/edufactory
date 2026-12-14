package com.hobeoung.edufactory.agent;

import java.util.UUID;

/** 에이전트 메모 — 세션 요약(SESSION_SUMMARY) · 직접 추가(MANUAL) · 가져옴(IMPORTED). L3 뒤 &lt;agent_memo&gt; 로 붙는다 */
public record AgentMemo(UUID id, UUID agentId, UUID sessionId, Integer sessionNo, String kind, String content,
    int tokenCount, boolean pinned, String status, UUID importedFrom, String createdAt, String updatedAt) {

  public static final String SESSION_SUMMARY = "SESSION_SUMMARY";
  public static final String MANUAL = "MANUAL";
  public static final String IMPORTED = "IMPORTED";
}
