import type { KnowledgeScope } from '../api/types';
import { MATERIAL_KINDS, MATERIAL_KIND_LABEL, ORIGINS, ORIGIN_LABELS } from '../lib/labels';
import { LabelPicker } from './pickers';
import { inputClass } from './ui';

const intOrNull = (s: string) => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};
const floatOrNull = (s: string) => {
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

function toggleIn(list: string[] | null | undefined, v: string): string[] | null {
  const cur = list ?? [];
  const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
  return next.length ? next : null;
}

function sameSet(a: string[] | null | undefined, b: string[] | null | undefined): boolean {
  const x = [...(a ?? [])].sort();
  const y = [...(b ?? [])].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/**
 * 지식 검색 범위 폼 — 에이전트 폼(topK·minSimilarity)과 카테고리 폼(perSource)이 같이 쓴다.
 * categoryLabelIds 를 주면 라벨이 카테고리 집합과 같을 때 "(카테고리)" 힌트를 보인다.
 */
export function KnowledgeScopeFields({
  value,
  onChange,
  categoryLabelIds = null,
  fields = ['topK', 'minSimilarity'],
}: {
  value: KnowledgeScope;
  onChange: (s: KnowledgeScope) => void;
  categoryLabelIds?: string[] | null;
  fields?: ('topK' | 'minSimilarity' | 'perSource')[];
}) {
  const set = <K extends keyof KnowledgeScope>(k: K, v: KnowledgeScope[K]) => onChange({ ...value, [k]: v });
  const fromCategory = !!categoryLabelIds && categoryLabelIds.length > 0 && sameSet(value.labelIds, categoryLabelIds);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <span className="text-[11px] text-slate-500">자료 종류 (선택 안 하면 전체)</span>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {MATERIAL_KINDS.map((k) => (
              <label key={k} className="text-xs text-slate-600 flex items-center gap-1">
                <input type="checkbox" checked={!!value.kinds?.includes(k)} onChange={() => set('kinds', toggleIn(value.kinds, k))} />
                {MATERIAL_KIND_LABEL[k]}
              </label>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] text-slate-500">출처 (선택 안 하면 전체)</span>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {ORIGINS.map((o) => (
              <label key={o} className="text-xs text-slate-600 flex items-center gap-1">
                <input type="checkbox" checked={!!value.origins?.includes(o)} onChange={() => set('origins', toggleIn(value.origins, o))} />
                {ORIGIN_LABELS[o]}
              </label>
            ))}
          </div>
          <label className="text-xs text-slate-600 flex items-center gap-1 pt-1">
            <input type="checkbox" checked={!!value.scoredFirst} onChange={(e) => set('scoredFirst', e.target.checked ? true : null)} />
            성적 있는 문항 우선
          </label>
        </div>
      </div>
      <div className="space-y-1">
        <span className="text-[11px] text-slate-500">
          라벨 범위{fromCategory && <span className="text-indigo-600"> (카테고리)</span>}
        </span>
        <LabelPicker value={value.labelIds ?? []} onChange={(ids) => set('labelIds', ids.length ? ids : null)} placeholder="라벨 선택 (선택 안 하면 전체)" />
        {categoryLabelIds && categoryLabelIds.length > 0 && !fromCategory && (
          <button type="button" className="text-[11px] text-indigo-600 hover:underline" onClick={() => set('labelIds', [...categoryLabelIds])}>
            카테고리 라벨 집합으로 되돌리기
          </button>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">연도 시작</span>
          <input
            type="number"
            value={value.yearFrom ?? ''}
            onChange={(e) => set('yearFrom', intOrNull(e.target.value))}
            placeholder="예: 2020"
            className={`${inputClass} w-full text-xs`}
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500">연도 끝</span>
          <input
            type="number"
            value={value.yearTo ?? ''}
            onChange={(e) => set('yearTo', intOrNull(e.target.value))}
            placeholder="예: 2026"
            className={`${inputClass} w-full text-xs`}
          />
        </label>
        {fields.includes('topK') && (
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">건수 (topK)</span>
            <input
              type="number"
              min={1}
              max={50}
              value={value.topK ?? ''}
              onChange={(e) => set('topK', intOrNull(e.target.value))}
              placeholder="설정 기본값"
              className={`${inputClass} w-full text-xs`}
            />
          </label>
        )}
        {fields.includes('minSimilarity') && (
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">최소 유사도</span>
            <input
              type="number"
              step="0.05"
              min={0}
              max={1}
              value={value.minSimilarity ?? ''}
              onChange={(e) => set('minSimilarity', floatOrNull(e.target.value))}
              placeholder="설정 기본값"
              className={`${inputClass} w-full text-xs`}
            />
          </label>
        )}
        {fields.includes('perSource') && (
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">출처당 상한</span>
            <input
              type="number"
              min={1}
              max={20}
              value={value.perSource ?? ''}
              onChange={(e) => set('perSource', intOrNull(e.target.value))}
              placeholder="설정 기본값"
              className={`${inputClass} w-full text-xs`}
            />
          </label>
        )}
      </div>
    </div>
  );
}
