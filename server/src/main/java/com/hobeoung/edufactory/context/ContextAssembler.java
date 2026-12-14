package com.hobeoung.edufactory.context;

import com.anthropic.models.messages.CacheControlEphemeral;
import com.anthropic.models.messages.TextBlockParam;
import com.hobeoung.edufactory.agent.Agent;
import com.hobeoung.edufactory.agent.AgentMemo;
import com.hobeoung.edufactory.agent.AgentMemoRepository;
import com.hobeoung.edufactory.common.TokenCounter;
import com.hobeoung.edufactory.knowledge.KnowledgeScope;
import com.hobeoung.edufactory.label.LabelRef;
import com.hobeoung.edufactory.label.LabelService;
import com.hobeoung.edufactory.studio.Prompts;
import com.hobeoung.edufactory.system.KnowledgeSettings;
import com.hobeoung.edufactory.system.SettingsService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * system 프롬프트 조립: [L0 공통] [L1 역할 + 코드 꼬리 ▸캐시] [L2 카테고리 ▸캐시] [L3 개별 + 메모 ▸캐시].
 * 공유 범위가 넓은 것부터 쌓아 같은 역할·카테고리의 에이전트끼리 접두사 캐시를 나눠 쓴다.
 * 활성 L0·L1 이 없으면(이관 전) 기존 Prompts.SYSTEM 한 블록으로 떨어진다.
 */
@Service
public class ContextAssembler {

  /** 조립 결과: 블록, 턴 기록용 스냅샷, 토큰 합 */
  public record Assembled(List<TextBlockParam> blocks, Map<String, Object> snapshot, int tokens,
      List<Preview> preview) {}

  /** 화면 미리보기 한 줄 */
  public record Preview(String layer, String name, int version, int tokens, boolean cacheBreak, UUID contextId,
      String text) {}

  private final ContextRepository contexts;
  private final CategoryRepository categories;
  private final AgentMemoRepository memos;
  private final LabelService labels;
  private final SettingsService settings;

  public ContextAssembler(ContextRepository contexts, CategoryRepository categories, AgentMemoRepository memos,
      LabelService labels, SettingsService settings) {
    this.contexts = contexts;
    this.categories = categories;
    this.memos = memos;
    this.labels = labels;
    this.settings = settings;
  }

  public Assembled assemble(Agent agent) {
    List<Preview> previews = new ArrayList<>();
    Map<String, Object> snapshot = new LinkedHashMap<>();
    String role = agent != null && agent.grader() ? Agent.GRADER : Agent.MAKER;

    Optional<ContextRepository.VersionRow> l0 = contexts.common().flatMap(c -> contexts.active(c.id()));
    Optional<ContextRepository.VersionRow> l1 = contexts.role(role).flatMap(c -> contexts.active(c.id()));
    if (l0.isEmpty() && l1.isEmpty()) {
      // 이관 전 — 코드 프롬프트 그대로
      String text = Prompts.SYSTEM;
      previews.add(new Preview("COMMON", "코드 프롬프트(이관 전)", 0, TokenCounter.estimate(text), true, null, text));
      snapshot.put("legacy", true);
      return new Assembled(List.of(block(text, true)), snapshot, TokenCounter.estimate(text), previews);
    }

    List<TextBlockParam> blocks = new ArrayList<>();
    int tokens = 0;
    // L0
    if (l0.isPresent()) {
      String text = l0.get().content();
      blocks.add(block(text, false));
      tokens += add(previews, snapshot, "L0", "COMMON", "공통 컨텍스트", l0.get(), text, false);
    }
    // L1 + 코드 꼬리 (도구 결과 형식·ref 규칙) — 역할 전체가 공유하는 첫 캐시 지점
    String tail = Agent.GRADER.equals(role) ? Prompts.ROLE_TAIL_GRADER : Prompts.ROLE_TAIL_MAKER;
    String l1Text = (l1.map(ContextRepository.VersionRow::content).orElse("")).strip() + "\n\n" + tail;
    blocks.add(block(l1Text, true));
    tokens += add(previews, snapshot, "L1", "ROLE", Agent.GRADER.equals(role) ? "채점 컨텍스트" : "제작 컨텍스트",
        l1.orElse(null), l1Text, true);

    if (agent != null) {
      // L2 카테고리
      Category category = agent.categoryId() == null ? null : categories.find(agent.categoryId()).orElse(null);
      if (category != null) {
        Optional<ContextRepository.VersionRow> l2 = contexts.category(category.id()).flatMap(c -> contexts.active(c.id()));
        String body = l2.map(ContextRepository.VersionRow::content).orElse("").strip();
        String text = "# 카테고리: " + category.name() + "\n" + body + "\n\n" + categoryScope(category);
        blocks.add(block(text, true));
        tokens += add(previews, snapshot, "L2", "CATEGORY", "카테고리 · " + category.name(), l2.orElse(null), text, true);
        snapshot.put("category", category.name());
      }
      // L3 개별 + 메모
      Optional<ContextRepository.VersionRow> l3 = contexts.agent(agent.id()).flatMap(c -> contexts.active(c.id()));
      List<AgentMemo> active = memos.list(agent.id(), true);
      KnowledgeSettings ks = settings.knowledge();
      String memoText = memoBlock(active, ks.contextCaps().l3memo() - l3.map(ContextRepository.VersionRow::tokenCount).orElse(0));
      String text = "# 에이전트: " + agent.name() + " (" + (agent.grader() ? "채점자" : "제작자") + ")\n"
          + l3.map(ContextRepository.VersionRow::content).orElse("").strip() + (memoText.isEmpty() ? "" : "\n\n" + memoText);
      blocks.add(block(text, true));
      tokens += add(previews, snapshot, "L3", "AGENT", "개별 · " + agent.name(), l3.orElse(null), text, true);
      snapshot.put("memos", active.stream().map(m -> m.id().toString()).toList());
    }
    snapshot.put("systemTokens", tokens);
    return new Assembled(blocks, snapshot, tokens, previews);
  }

  private int add(List<Preview> previews, Map<String, Object> snapshot, String key, String layer, String name,
      ContextRepository.VersionRow v, String text, boolean cacheBreak) {
    int t = TokenCounter.estimate(text);
    previews.add(new Preview(layer, name, v == null ? 0 : v.version(), t, cacheBreak, v == null ? null : v.contextId(),
        text));
    Map<String, Object> s = new LinkedHashMap<>();
    s.put("contextId", v == null ? null : v.contextId());
    s.put("version", v == null ? 0 : v.version());
    s.put("tokens", t);
    snapshot.put(key, s);
    return t;
  }

  /** 카테고리의 구조화 범위 블록 — 모델이 "이 카테고리의 자료 범위"를 알게 한다 */
  String categoryScope(Category category) {
    KnowledgeScope scope = category.scopeWithLabels();
    StringBuilder sb = new StringBuilder("<category_scope>\n");
    List<UUID> ids = scope.labelIdsOr(List.of());
    if (!ids.isEmpty()) {
      Map<UUID, LabelRef> refs = labels.refs(ids);
      sb.append("- 라벨 집합: ").append(String.join(", ", ids.stream()
          .map(id -> refs.containsKey(id) ? refs.get(id).group() + "/" + refs.get(id).name() : id.toString()).toList()))
          .append('\n');
    }
    if (scope.kinds() != null && !scope.kinds().isEmpty()) {
      sb.append("- 자료 종류: ").append(String.join(", ", scope.kinds())).append('\n');
    }
    if (scope.origins() != null && !scope.origins().isEmpty()) {
      sb.append("- 출처: ").append(String.join(", ", scope.origins())).append('\n');
    }
    if (scope.yearFrom() != null || scope.yearTo() != null) {
      sb.append("- 연도: ").append(scope.yearFrom() == null ? "" : scope.yearFrom()).append(" ~ ")
          .append(scope.yearTo() == null ? "" : scope.yearTo()).append('\n');
    }
    if (category.defaultConditions() != null && category.defaultConditions().outputKind() != null) {
      sb.append("- 기본 산출물 종류: ").append(category.defaultConditions().outputKind()).append('\n');
    }
    return sb.append("</category_scope>").toString();
  }

  /** 메모 블록 — 고정 먼저·최신순, 상한을 넘으면 오래된 것부터 첫 줄만 남긴다 */
  static String memoBlock(List<AgentMemo> active, int budgetTokens) {
    if (active.isEmpty()) {
      return "";
    }
    StringBuilder sb = new StringBuilder("<agent_memo>\n이 에이전트가 앞선 세션에서 만든 것들의 요약입니다. 소재·구성이 겹치지 않게 참고하세요.\n");
    int used = 0;
    for (AgentMemo m : active) {
      String line = "- " + (m.sessionNo() == null ? "" : "[세션 " + m.sessionNo() + "] ") + m.content().strip();
      int t = TokenCounter.estimate(line);
      if (!m.pinned() && used + t > Math.max(300, budgetTokens)) {
        String first = line.lines().findFirst().orElse(line);
        line = first.length() > 80 ? first.substring(0, 80) + "…" : first;
        t = TokenCounter.estimate(line);
      }
      sb.append(line).append('\n');
      used += t;
    }
    return sb.append("</agent_memo>").toString();
  }

  private static TextBlockParam block(String text, boolean cache) {
    TextBlockParam.Builder b = TextBlockParam.builder().text(text);
    if (cache) {
      b.cacheControl(CacheControlEphemeral.builder().build());
    }
    return b.build();
  }
}
