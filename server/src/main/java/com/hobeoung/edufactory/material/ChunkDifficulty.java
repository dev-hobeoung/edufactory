package com.hobeoung.edufactory.material;

/** 청크 난이도 속성 — rate 는 정답률(0~1), basis 는 MEASURED(성적 실측)·PROXY(kNN 추정) */
public record ChunkDifficulty(Double rate, String basis) {}
