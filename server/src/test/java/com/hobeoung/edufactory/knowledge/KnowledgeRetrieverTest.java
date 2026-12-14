package com.hobeoung.edufactory.knowledge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.hobeoung.edufactory.common.TokenCounter;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class KnowledgeRetrieverTest {

  private static RetrievedItem item(int i, int excerptLen) {
    return new RetrievedItem("chunk:" + UUID.randomUUID(), i % 2 == 0 ? "PAST" : null, UUID.randomUUID(), "자료 " + i,
        i + "번", "QUESTION", RetrievedItem.Difficulty.of(0.31, 1204, "MEASURED", 0.4, 0.65), 0.8, false,
        "본문 ".repeat(excerptLen / 3));
  }

  @Test
  void renderShrinksExcerptsThenDropsItemsToFitCap() {
    List<RetrievedItem> items = new ArrayList<>();
    for (int i = 0; i < 8; i++) {
      items.add(item(i, 600));
    }
    String full = KnowledgeRetriever.render(items, 100000, 0);
    assertTrue(full.contains("[k8]"));
    String tight = KnowledgeRetriever.render(items, 600, 1);
    assertTrue(TokenCounter.estimate(tight) <= 600 || !tight.contains("[k2]"));
    assertTrue(tight.startsWith("<retrieved_knowledge>"));
    assertTrue(tight.endsWith("</retrieved_knowledge>"));
    assertTrue(tight.contains("에이전트 메모 1건"));
  }

  @Test
  void difficultyDescribesBasisAndLevel() {
    RetrievedItem.Difficulty d = RetrievedItem.Difficulty.of(0.31, 1204, "MEASURED", 0.4, 0.65);
    assertEquals("HARD", d.level());
    assertEquals("어려움 · 실측 31% n=1204", d.describe());
    assertEquals("보통 · 추정 47%", RetrievedItem.Difficulty.of(0.47, null, "PROXY", 0.4, 0.65).describe());
    assertEquals("기출", KnowledgeRetriever.originName("PAST"));
  }

  @Test
  void parsesPgVectorText() {
    float[] v = DifficultyAttributeService.parse("[0.1, -0.25,3]");
    assertEquals(3, v.length);
    assertEquals(-0.25f, v[1]);
  }
}
