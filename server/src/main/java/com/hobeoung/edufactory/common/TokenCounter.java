package com.hobeoung.edufactory.common;

/**
 * 토큰 수 추정 — 컨텍스트 상한 검사·화면 표시용. 영문·기호는 4자당 1토큰, 한글 등 비ASCII 는 1.5자당 1토큰으로 잡는다
 * (Claude 토크나이저와 ±15% 안쪽. 정확한 값은 요청 뒤 usage 로 확인한다).
 */
public final class TokenCounter {

  private TokenCounter() {}

  public static int estimate(String text) {
    if (text == null || text.isEmpty()) {
      return 0;
    }
    int ascii = 0;
    int other = 0;
    for (int i = 0; i < text.length(); i++) {
      if (text.charAt(i) < 128) {
        ascii++;
      } else {
        other++;
      }
    }
    return (int) Math.ceil(ascii / 4.0 + other / 1.5);
  }
}
