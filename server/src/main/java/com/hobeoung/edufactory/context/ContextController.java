package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.auth.CurrentUser;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/contexts")
public class ContextController {

  private final ContextService service;

  public ContextController(ContextService service) {
    this.service = service;
  }

  @GetMapping
  public ContextService.Tree tree() {
    return service.tree();
  }

  @GetMapping("/{id}")
  public ContextService.Detail detail(@PathVariable UUID id) {
    return service.detail(id);
  }

  @GetMapping("/{id}/versions/{v}")
  public ContextService.Version version(@PathVariable UUID id, @PathVariable int v) {
    return service.version(id, v);
  }

  public record DraftInput(String content, String changeNote) {}

  @PostMapping("/{id}/versions")
  public ContextService.Version saveDraft(@PathVariable UUID id, @RequestBody DraftInput in) {
    return service.saveDraft(id, in.content(), in.changeNote(), CurrentUser.idOrNull());
  }

  @PostMapping("/{id}/versions/{v}/activate")
  public ContextService.Activation activate(@PathVariable UUID id, @PathVariable int v) {
    return service.activate(id, v);
  }

  @PostMapping("/{id}/versions/{v}/reactivate")
  public ContextService.Activation reactivate(@PathVariable UUID id, @PathVariable int v) {
    return service.reactivate(id, v);
  }

  @GetMapping("/{id}/diff")
  public Map<String, List<ContextService.DiffLine>> diff(@PathVariable UUID id, @RequestParam int from,
      @RequestParam int to) {
    return Map.of("lines", service.diff(id, from, to));
  }

  public record PreviewInput(String content) {}

  @PostMapping("/preview-tokens")
  public Map<String, Integer> previewTokens(@RequestBody PreviewInput in) {
    return Map.of("tokens", service.previewTokens(in.content()));
  }

  public record AbsorbInput(UUID ruleId) {}

  @PostMapping("/{id}/absorb-rule")
  public ContextService.Detail absorbRule(@PathVariable UUID id, @RequestBody AbsorbInput in) {
    return service.absorbRule(id, in.ruleId(), CurrentUser.idOrNull());
  }
}
