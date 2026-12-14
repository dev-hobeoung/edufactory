import clsx from 'clsx';
import type { ChunkType, Difficulty, KnowledgeScope, LabelRef, MaterialKind, MaterialOrigin } from '../api/types';
import { num, pct } from '../lib/format';
import {
  CHUNK_TYPE_LABEL,
  DIFFICULTY_BASIS_LABELS,
  DIFFICULTY_LEVEL_LABELS,
  MATERIAL_KIND_LABEL,
  ORIGIN_LABELS,
  ORIGIN_TONE,
} from '../lib/labels';
import { Chip } from './ui';

/** 출처 칩 — 기출 blue · 모의 purple · 자체 outline · 외부 amber */
export function OriginChip({ origin, className }: { origin: MaterialOrigin | null | undefined; className?: string }) {
  if (!origin) return <span className="text-slate-300">—</span>;
  return <Chip className={clsx(ORIGIN_TONE[origin], className)}>{ORIGIN_LABELS[origin]}</Chip>;
}

/** 난이도 문구: "어려움 · 실측 31% n=1,204" / "보통 · 추정 47%" / "수동 · 보통" */
export function difficultyText(d: Difficulty | null | undefined): string | null {
  if (!d || (!d.level && d.rate === null && !d.basis)) return null;
  const level = d.level ? DIFFICULTY_LEVEL_LABELS[d.level] : null;
  switch (d.basis) {
    case 'MEASURED':
      return [level, `실측 ${pct(d.rate)}${d.n !== null ? ` n=${num(d.n)}` : ''}`].filter(Boolean).join(' · ');
    case 'PROXY':
      return [level, `추정 ${pct(d.rate)}`].filter(Boolean).join(' · ');
    case 'MANUAL':
      return ['수동', level].filter(Boolean).join(' · ');
    default:
      return [level, d.rate !== null ? pct(d.rate) : null].filter(Boolean).join(' · ') || null;
  }
}

export function DifficultyChip({ difficulty, className }: { difficulty: Difficulty | null | undefined; className?: string }) {
  const text = difficultyText(difficulty);
  if (!text) return <span className="text-slate-300">—</span>;
  const title = difficulty?.basis ? `근거: ${DIFFICULTY_BASIS_LABELS[difficulty.basis]}` : undefined;
  return (
    <Chip className={clsx('bg-amber-50 text-amber-700', className)} title={title}>
      {text}
    </Chip>
  );
}

const KIND_SET = new Set(Object.keys(MATERIAL_KIND_LABEL));
const ORIGIN_SET = new Set(Object.keys(ORIGIN_LABELS));
const CHUNK_SET = new Set(Object.keys(CHUNK_TYPE_LABEL));

/** 지식 검색 범위를 한 줄 문장으로 (카드 요약) */
export function scopeSummary(scope: KnowledgeScope | null | undefined, labels: LabelRef[] = []): string {
  if (!scope) return '전체';
  const out: string[] = [];
  if (scope.kinds?.length)
    out.push(scope.kinds.map((k) => (KIND_SET.has(k) ? MATERIAL_KIND_LABEL[k as MaterialKind] : k)).join('·'));
  if (scope.origins?.length)
    out.push(scope.origins.map((o) => (ORIGIN_SET.has(o) ? ORIGIN_LABELS[o as MaterialOrigin] : o)).join('·'));
  if (scope.labelIds?.length) {
    const names = scope.labelIds.map((id) => labels.find((l) => l.id === id)?.name ?? null).filter(Boolean);
    out.push(names.length ? `라벨 ${names.join('·')}` : `라벨 ${scope.labelIds.length}개`);
  }
  if (scope.yearFrom || scope.yearTo) out.push(`${scope.yearFrom ?? ''}~${scope.yearTo ?? ''}년`);
  if (scope.scoredFirst) out.push('성적 있는 문항 우선');
  if (scope.chunkTypes?.length)
    out.push(scope.chunkTypes.map((c) => (CHUNK_SET.has(c) ? CHUNK_TYPE_LABEL[c as ChunkType] : c)).join('·'));
  if (scope.topK) out.push(`top ${scope.topK}`);
  if (scope.minSimilarity) out.push(`유사도 ≥ ${scope.minSimilarity}`);
  if (scope.perSource) out.push(`출처당 ${scope.perSource}`);
  return out.length ? out.join(' · ') : '전체';
}

/** 범위 필드별 표시 행 — effective 값과 어디서 왔는지("(카테고리)") */
export type ScopeRow = { key: keyof KnowledgeScope; label: string; value: string; inherited: boolean };

function has(v: unknown): boolean {
  if (v === null || v === undefined || v === false) return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

export function scopeRows(
  effective: KnowledgeScope,
  own: KnowledgeScope | null,
  inherited: KnowledgeScope | null,
  labels: LabelRef[] = [],
): ScopeRow[] {
  const fmt = (key: keyof KnowledgeScope, v: unknown): string => {
    if (!has(v)) return '전체';
    switch (key) {
      case 'kinds':
        return (v as string[]).map((k) => (KIND_SET.has(k) ? MATERIAL_KIND_LABEL[k as MaterialKind] : k)).join(' · ');
      case 'origins':
        return (v as string[]).map((o) => (ORIGIN_SET.has(o) ? ORIGIN_LABELS[o as MaterialOrigin] : o)).join(' · ');
      case 'chunkTypes':
        return (v as string[]).map((c) => (CHUNK_SET.has(c) ? CHUNK_TYPE_LABEL[c as ChunkType] : c)).join(' · ');
      case 'labelIds':
        return (v as string[]).map((id) => labels.find((l) => l.id === id)?.name ?? '(삭제된 라벨)').join(' · ');
      case 'scoredFirst':
        return v ? '예' : '아니오';
      default:
        return String(v);
    }
  };
  const rows: [keyof KnowledgeScope, string][] = [
    ['kinds', '자료 종류'],
    ['origins', '출처'],
    ['labelIds', '라벨'],
    ['yearFrom', '연도 시작'],
    ['yearTo', '연도 끝'],
    ['scoredFirst', '성적 문항 우선'],
    ['topK', '건수'],
    ['minSimilarity', '최소 유사도'],
    ['perSource', '출처당 상한'],
  ];
  return rows.map(([key, label]) => ({
    key,
    label,
    value: fmt(key, effective[key]),
    inherited: !has(own?.[key]) && has(inherited?.[key]),
  }));
}
