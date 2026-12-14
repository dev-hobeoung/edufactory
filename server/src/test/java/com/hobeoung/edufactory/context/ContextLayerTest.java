package com.hobeoung.edufactory.context;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.hobeoung.edufactory.agent.AgentMemo;
import com.hobeoung.edufactory.common.TokenCounter;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import com.hobeoung.edufactory.system.MigrationService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ContextLayerTest {

  @Test
  void seedSplitsSystemPromptByHeading() {
    Map<String, String> s = MigrationService.sections("머리말\n# 일하는 방식\n- a\n# 산출물 형식\n- b\n# 답변\n- c\n");
    assertEquals(List.of("", "일하는 방식", "산출물 형식", "답변"), List.copyOf(s.keySet()));
    assertTrue(s.get("").startsWith("머리말"));
    assertEquals("- b\n", s.get("산출물 형식"));
  }

  @Test
  void scopeOverridesOnlyNonNullFields() {
    KnowledgeScope base = new KnowledgeScope(List.of(UUID.randomUUID()), List.of("EXAM"), List.of("PAST"), 2020, 2026,
        true, null, 8, 0.45, 3);
    KnowledgeScope own = new KnowledgeScope(null, null, List.of("MOCK"), null, null, null, null, 5, null, null);
    KnowledgeScope eff = own.over(base);
    assertEquals(base.labelIds(), eff.labelIds());
    assertEquals(List.of("MOCK"), eff.origins());
    assertEquals(5, eff.topKOr(8));
    assertEquals(0.45, eff.minSimilarityOr(0.3));
    assertTrue(eff.accepts("EXAM", "MOCK", 2024));
    assertFalse(eff.accepts("NOTE", "MOCK", 2024));
    assertFalse(eff.accepts("EXAM", "PAST", 2024));
    assertFalse(eff.accepts("EXAM", "MOCK", 2010));
  }

  @Test
  void ruleMatcherSupportsAgentAndCategory() {
    UUID agent = UUID.randomUUID();
    UUID category = UUID.randomUUID();
    ContextRule.Condition c = new ContextRule.Condition("ALL", List.of(
        new ContextRule.Clause("agent", "any", List.of(agent.toString())),
        new ContextRule.Clause("category", "none", List.of(UUID.randomUUID().toString()))));
    assertTrue(RuleMatcher.matches(c, Conditions.empty(), "", agent, category));
    assertFalse(RuleMatcher.matches(c, Conditions.empty(), "", UUID.randomUUID(), category));
    assertFalse(RuleMatcher.matches(c, Conditions.empty(), ""));
  }

  @Test
  void diffMarksAddedAndRemovedLines() {
    List<ContextService.DiffLine> d = ContextService.diffLines(List.of("a", "b", "c"), List.of("a", "c", "d"));
    assertEquals(List.of("same", "del", "same", "add"), d.stream().map(ContextService.DiffLine::type).toList());
  }

  @Test
  void memoBlockFoldsOldMemosOverBudget() {
    AgentMemo pinned = new AgentMemo(UUID.randomUUID(), UUID.randomUUID(), null, 1, "SESSION_SUMMARY", "고정 메모 " + "가".repeat(200),
        0, true, "ACTIVE", null, null, null);
    AgentMemo old = new AgentMemo(UUID.randomUUID(), UUID.randomUUID(), null, 2, "SESSION_SUMMARY", "오래된 메모\n둘째 줄 " + "나".repeat(400),
        0, false, "ACTIVE", null, null, null);
    String block = ContextAssembler.memoBlock(List.of(pinned, old), 300);
    assertTrue(block.contains("<agent_memo>"));
    assertTrue(block.contains("가".repeat(200)), "고정 메모는 줄이지 않는다");
    assertFalse(block.contains("나".repeat(400)), "상한을 넘는 오래된 메모는 첫 줄만 남긴다");
    assertTrue(TokenCounter.estimate(block) < TokenCounter.estimate(pinned.content()) + 300);
  }

  @Test
  void tokenEstimateCountsKoreanDenser() {
    assertEquals(0, TokenCounter.estimate(""));
    assertTrue(TokenCounter.estimate("가나다라마바사") > TokenCounter.estimate("abcdefg"));
  }
}
