package com.hobeoung.edufactory.document;

import java.util.UUID;

/** 결과물 이벤트 */
public final class DocumentEvents {

  private DocumentEvents() {}

  /** 상태가 FINAL 로 바뀜 — 에이전트 메모 자동 요약의 신호 */
  public record Finalized(UUID documentId) {}
}
