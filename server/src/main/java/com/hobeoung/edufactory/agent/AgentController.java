package com.hobeoung.edufactory.agent;

import com.hobeoung.edufactory.auth.CurrentUser;
import com.hobeoung.edufactory.context.Conditions;
import com.hobeoung.edufactory.studio.ConversationRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/agents")
public class AgentController {

  private final AgentManageService service;
  private final AgentMemoService memos;

  public AgentController(AgentManageService service, AgentMemoService memos) {
    this.service = service;
    this.memos = memos;
  }

  @GetMapping
  public List<AgentManageService.Summary> list(@RequestParam(required = false) String status,
      @RequestParam(required = false) String q, @RequestParam(required = false) UUID categoryId,
      @RequestParam(required = false) String type) {
    return service.list(status, q, categoryId, type);
  }

  @PostMapping
  public AgentManageService.Detail create(@RequestBody AgentManageService.Create in) {
    return service.create(in, CurrentUser.idOrNull());
  }

  @GetMapping("/{id}")
  public AgentManageService.Detail get(@PathVariable UUID id) {
    return service.detail(id);
  }

  @PatchMapping("/{id}")
  public AgentManageService.Detail update(@PathVariable UUID id, @RequestBody AgentManageService.Patch in) {
    return service.update(id, in);
  }

  @DeleteMapping("/{id}")
  public ResponseEntity<Void> delete(@PathVariable UUID id) {
    service.delete(id);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/{id}/context")
  public Map<String, Object> context(@PathVariable UUID id) {
    return service.preview(id);
  }

  @GetMapping("/{id}/context/raw")
  public Map<String, Object> contextRaw(@PathVariable UUID id) {
    return service.raw(id);
  }

  public record NewSession(String title, Conditions conditions) {}

  @PostMapping("/{id}/sessions")
  public ConversationRepository.Summary createSession(@PathVariable UUID id,
      @RequestBody(required = false) NewSession body) {
    return service.createSession(id, body == null ? null : body.title(), body == null ? null : body.conditions(),
        CurrentUser.idOrNull());
  }

  @GetMapping("/{id}/memos")
  public List<AgentMemo> memos(@PathVariable UUID id) {
    return memos.list(id);
  }

  @PostMapping("/{id}/memos")
  public AgentMemo addMemo(@PathVariable UUID id, @RequestBody AgentMemoService.Input in) {
    return memos.add(id, in);
  }

  @PatchMapping("/{id}/memos/{memoId}")
  public AgentMemo updateMemo(@PathVariable UUID id, @PathVariable UUID memoId,
      @RequestBody AgentMemoService.Input in) {
    return memos.update(id, memoId, in);
  }

  @DeleteMapping("/{id}/memos/{memoId}")
  public ResponseEntity<Void> deleteMemo(@PathVariable UUID id, @PathVariable UUID memoId) {
    memos.delete(id, memoId);
    return ResponseEntity.noContent().build();
  }

  public record ImportInput(UUID fromAgentId, List<UUID> memoIds) {}

  @PostMapping("/{id}/memos/import")
  public List<AgentMemo> importMemos(@PathVariable UUID id, @RequestBody ImportInput in) {
    return service.importMemos(id, in.fromAgentId(), in.memoIds());
  }
}
