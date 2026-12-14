package com.hobeoung.edufactory.context;

import com.hobeoung.edufactory.auth.CurrentUser;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
@RequestMapping("/categories")
public class CategoryController {

  private final CategoryService service;

  public CategoryController(CategoryService service) {
    this.service = service;
  }

  @GetMapping
  public List<CategoryService.View> list(@RequestParam(defaultValue = "false") boolean includeArchived) {
    return service.list(includeArchived);
  }

  @PostMapping
  public CategoryService.View create(@RequestBody CategoryService.Input in) {
    return service.create(in, CurrentUser.idOrNull());
  }

  @GetMapping("/{id}")
  public CategoryService.View get(@PathVariable UUID id) {
    return service.view(id);
  }

  @PatchMapping("/{id}")
  public CategoryService.View update(@PathVariable UUID id, @RequestBody CategoryService.Input in) {
    return service.update(id, in);
  }

  @DeleteMapping("/{id}")
  public Map<String, Object> delete(@PathVariable UUID id) {
    boolean deleted = service.delete(id);
    return Map.of("deleted", deleted, "archived", !deleted);
  }
}
