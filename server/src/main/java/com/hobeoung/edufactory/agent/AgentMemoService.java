package com.hobeoung.edufactory.agent;

import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.TextBlockParam;
import com.fasterxml.jackson.databind.JsonNode;
import com.hobeoung.edufactory.ai.ClaudeClientProvider;
import com.hobeoung.edufactory.ai.StructuredCall;
import com.hobeoung.edufactory.common.ApiException;
import com.hobeoung.edufactory.common.Sql;
import com.hobeoung.edufactory.common.TokenCounter;
import com.hobeoung.edufactory.document.DocPayload;
import com.hobeoung.edufactory.document.DocumentEvents;
import com.hobeoung.edufactory.document.DocumentRepository;
import com.hobeoung.edufactory.document.DocumentSummary;
import com.hobeoung.edufactory.document.DocumentVersion;
import com.hobeoung.edufactory.studio.ConversationRepository;
import com.hobeoung.edufactory.studio.MessageRepository;
import com.hobeoung.edufactory.studio.Prompts;
import com.hobeoung.edufactory.system.SettingsService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/** 에이전트 메모: 직접 추가·수정 + 결과물 확정 시 세션 요약 자동 생성(Claude 1회, purpose=memo) */
@Service
public class AgentMemoService {

  private static final Logger log = LoggerFactory.getLogger(AgentMemoService.class);

  private final AgentMemoRepository repo;
  private final AgentRepository agents;
  private final ConversationRepository conversations;
  private final MessageRepository messages;
  private final DocumentRepository documents;
  private final StructuredCall structured;
  private final ClaudeClientProvider claude;
  private final SettingsService settings;
  private final Executor executor;

  public AgentMemoService(AgentMemoRepository repo, AgentRepository agents, ConversationRepository conversations,
      MessageRepository messages, DocumentRepository documents, StructuredCall structured,
      ClaudeClientProvider claude, SettingsService settings, @Qualifier("materialExecutor") Executor executor) {
    this.repo = repo;
    this.agents = agents;
    this.conversations = conversations;
    this.messages = messages;
    this.documents = documents;
    this.structured = structured;
    this.claude = claude;
    this.settings = settings;
    this.executor = executor;
  }

  public List<AgentMemo> list(UUID agentId) {
    agents.get(agentId);
    return repo.list(agentId, false);
  }

  public record Input(String content, Boolean pinned, String status) {}

  public AgentMemo add(UUID agentId, Input in) {
    agents.get(agentId);
    String content = Sql.str(in.content());
    if (content == null) {
      throw ApiException.badRequest("메모 내용을 입력하세요");
    }
    UUID id = repo.insert(agentId, AgentMemo.MANUAL, content, TokenCounter.estimate(content),
        Boolean.TRUE.equals(in.pinned()), null);
    return repo.get(id);
  }

  public AgentMemo update(UUID agentId, UUID memoId, Input in) {
    AgentMemo m = repo.get(memoId);
    if (!m.agentId().equals(agentId)) {
      throw ApiException.notFound("메모");
    }
    String content = in.content() == null ? null : Sql.str(in.content());
    if (in.status() != null && !List.of("ACTIVE", "RETIRED").contains(in.status())) {
      throw ApiException.badRequest("상태는 ACTIVE·RETIRED 중 하나입니다");
    }
    repo.update(memoId, content, content == null ? null : TokenCounter.estimate(content), in.pinned(), in.status());
    return repo.get(memoId);
  }

  public void delete(UUID agentId, UUID memoId) {
    AgentMemo m = repo.get(memoId);
    if (!m.agentId().equals(agentId)) {
      throw ApiException.notFound("메모");
    }
    repo.delete(memoId);
  }

  /** 결과물이 FINAL 이 되면 그 세션을 요약해 메모로 (설정 memoAutoSummary) */
  @EventListener
  public void onFinalized(DocumentEvents.Finalized e) {
    if (!settings.knowledge().memoAutoSummary() || !claude.configured()) {
      return;
    }
    executor.execute(() -> {
      try {
        summarizeDocument(e.documentId());
      } catch (RuntimeException ex) {
        log.warn("세션 요약 메모 생성 실패 document={}", e.documentId(), ex);
      }
    });
  }

  public AgentMemo summarizeDocument(UUID documentId) {
    DocumentSummary doc = documents.get(documentId);
    if (doc.conversationId() == null) {
      return null;
    }
    Agent agent = agents.findByConversation(doc.conversationId()).orElse(null);
    if (agent == null) {
      return null;
    }
    ConversationRepository.Summary session = conversations.get(doc.conversationId());
    DocumentVersion v = documents.version(documentId, doc.currentVersion()).orElse(null);
    String caseText = caseText(session, v);
    JsonNode out = structured.run(settings.get().model(), "low", Prompts.MEMO_SUMMARY,
        List.of(ContentBlockParam.ofText(TextBlockParam.builder().text(caseText).build())), schema(), "memo");
    String summary = out.path("summary").asText("").strip();
    if (summary.isEmpty()) {
      return null;
    }
    StringBuilder sb = new StringBuilder();
    sb.append('[').append(session.sessionNo() == null ? "세션" : "세션 " + session.sessionNo());
    if (v != null) {
      sb.append(" · 결과물 v").append(v.version());
    }
    sb.append("] ").append(summary);
    List<String> materials = strings(out.path("materials"));
    if (!materials.isEmpty()) {
      sb.append(" / 소재: ").append(String.join(", ", materials));
    }
    List<String> todo = strings(out.path("todo"));
    if (!todo.isEmpty()) {
      sb.append(" / 남은 과제: ").append(String.join("; ", todo));
    }
    String content = sb.length() > 600 ? sb.substring(0, 600) + "…" : sb.toString();
    UUID id = repo.upsertSessionSummary(agent.id(), session.id(), content, TokenCounter.estimate(content));
    return repo.find(id).orElseGet(() -> repo.list(agent.id(), false).stream()
        .filter(m -> session.id().equals(m.sessionId())).findFirst().orElse(null));
  }

  String caseText(ConversationRepository.Summary session, DocumentVersion v) {
    StringBuilder sb = new StringBuilder("<session title=\"").append(session.title()).append("\">\n");
    List<Map<String, Object>> turns = messages.turns(session.id());
    int from = Math.max(0, turns.size() - 6);
    for (Map<String, Object> t : turns.subList(from, turns.size())) {
      String text = String.valueOf(t.getOrDefault("text", ""));
      if (text.isBlank()) {
        continue;
      }
      sb.append(t.get("role")).append(": ").append(text.length() > 1200 ? text.substring(0, 1200) + "…" : text)
          .append('\n');
    }
    sb.append("</session>\n");
    if (v != null && v.payload() != null) {
      DocPayload p = v.payload();
      sb.append("<document version=\"").append(v.version()).append("\" kind=\"").append(p.kind()).append("\">\n")
          .append("title: ").append(p.title()).append('\n');
      if (p.summary() != null) {
        sb.append("summary: ").append(p.summary()).append('\n');
      }
      for (DocPayload.Item item : p.items()) {
        sb.append("- ").append(item.number()).append(". [").append(item.type()).append(item.score() == null ? "" : " · "
            + item.score() + "점").append(item.difficulty() == null ? "" : " · 예상 " + Math.round(item.difficulty() * 100) + "%")
            .append("] ").append(item.stem() == null ? "" : item.stem().replaceAll("\\s+", " ").strip())
            .append('\n');
      }
      sb.append("</document>");
    }
    return sb.toString();
  }

  static Map<String, Object> schema() {
    Map<String, Object> rates = new LinkedHashMap<>();
    rates.put("type", "object");
    rates.put("properties", Map.of("ai", Map.of("type", List.of("number", "null"))));
    rates.put("required", List.of("ai"));
    rates.put("additionalProperties", false);
    Map<String, Object> props = new LinkedHashMap<>();
    props.put("summary", Map.of("type", "string"));
    props.put("materials", Map.of("type", "array", "items", Map.of("type", "string")));
    props.put("rates", rates);
    props.put("todo", Map.of("type", "array", "items", Map.of("type", "string")));
    Map<String, Object> schema = new LinkedHashMap<>();
    schema.put("type", "object");
    schema.put("properties", props);
    schema.put("required", List.of("summary", "materials", "rates", "todo"));
    schema.put("additionalProperties", false);
    return schema;
  }

  private static List<String> strings(JsonNode arr) {
    List<String> out = new ArrayList<>();
    if (arr != null && arr.isArray()) {
      arr.forEach(n -> {
        if (!n.asText().isBlank()) {
          out.add(n.asText());
        }
      });
    }
    return out;
  }
}
