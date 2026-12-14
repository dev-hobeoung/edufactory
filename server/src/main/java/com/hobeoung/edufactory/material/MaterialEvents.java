package com.hobeoung.edufactory.material;

import java.util.UUID;

public final class MaterialEvents {

  private MaterialEvents() {}

  /** 시험 문항의 정답·배점·유형이 바뀌었거나 문항이 지워짐 — 성적 통계를 다시 낸다 */
  public record ItemChanged(UUID materialId) {}

  /** 출처·연도·수동 난이도·검색 제외가 바뀜 → 난이도 속성 재집계 */
  public record AttributesChanged(UUID materialId) {}

  /** 성적 통계(ef_item_stat)가 다시 계산됨 → 난이도 속성 재집계 */
  public record StatsRecomputed(UUID materialId) {}
}
