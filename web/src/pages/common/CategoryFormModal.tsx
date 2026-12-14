import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import {
  EMPTY_CONDITIONS,
  EMPTY_SCOPE,
  normalizeConditions,
  type Category,
  type CategoryInput,
  type Conditions,
  type KnowledgeScope,
  type OutputKind,
} from '../../api/types';
import { LabelPicker, MultiToggle } from '../../components/pickers';
import { KnowledgeScopeFields } from '../../components/ScopeFields';
import { Button, ConfirmButton, ErrorBanner, Field, Modal, inputClass } from '../../components/ui';
import { OUTPUT_KINDS, OUTPUT_KIND_LABEL, QUESTION_TYPES, QUESTION_TYPE_LABEL } from '../../lib/labels';
import { useToast } from '../../lib/toast';

const intOrNull = (s: string) => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function isEmptyConditions(c: Conditions): boolean {
  return JSON.stringify(c) === JSON.stringify(EMPTY_CONDITIONS);
}

function CategoryForm({ initial, onClose, onSaved }: { initial: Category | null; onClose: () => void; onSaved?: (c: Category) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? '');
  const [labelIds, setLabelIds] = useState<string[]>(initial?.labelIds ?? []);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [cond, setCond] = useState<Conditions>(normalizeConditions(initial?.defaultConditions));
  const [scope, setScope] = useState<KnowledgeScope>(initial?.knowledgeScope ?? EMPTY_SCOPE);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Conditions>(k: K, v: Conditions[K]) => setCond({ ...cond, [k]: v });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['categories'] });
    qc.invalidateQueries({ queryKey: ['contexts'] });
    qc.invalidateQueries({ queryKey: ['agents'] });
  };
  const body = (): CategoryInput => ({
    name: name.trim(),
    labelIds,
    description: description.trim() || null,
    defaultConditions: isEmptyConditions(cond) ? null : cond,
    knowledgeScope: scope,
  });
  const save = useMutation({
    mutationFn: () => (initial ? api.updateCategory(initial.id, body()) : api.createCategory(body())),
    onSuccess: (c) => {
      toast(initial ? '카테고리를 저장했습니다' : `카테고리 「${c.name}」을 만들었습니다`);
      invalidate();
      onSaved?.(c);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteCategory(initial!.id),
    onSuccess: () => {
      toast('카테고리를 삭제했습니다');
      invalidate();
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="이름">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 고2 수학" className={`${inputClass} w-full`} />
        </Field>
        <Field label="설명 (선택)">
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={`${inputClass} w-full`} />
        </Field>
      </div>
      <div className="space-y-1">
        <span className="text-xs font-medium text-slate-500">라벨 집합 — 이 카테고리의 에이전트가 기본으로 보는 범위</span>
        <LabelPicker value={labelIds} onChange={setLabelIds} placeholder="라벨 선택 (예: 과목·수학, 학년·고2)" />
      </div>

      <section className="space-y-2 border border-slate-200 rounded-lg p-3">
        <div className="font-semibold text-sm text-slate-700">기본 조건</div>
        <div className="text-xs text-slate-500">이 카테고리의 새 세션에 미리 채워지는 조건입니다. 세션에서 바꿀 수 있습니다.</div>
        <div className="grid grid-cols-6 gap-2.5">
          <label className="col-span-2 space-y-1">
            <span className="text-[11px] text-slate-500">만들 자료 종류</span>
            <select
              value={cond.outputKind ?? ''}
              onChange={(e) => set('outputKind', (e.target.value || null) as OutputKind | null)}
              className={`${inputClass} w-full text-xs`}
            >
              <option value="">자동</option>
              {OUTPUT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {OUTPUT_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 space-y-1">
            <span className="text-[11px] text-slate-500">대상</span>
            <input value={cond.audience ?? ''} onChange={(e) => set('audience', e.target.value || null)} placeholder="예: 고2 중위권" className={`${inputClass} w-full text-xs`} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">문항 수</span>
            <input type="number" min={1} value={cond.itemCount ?? ''} onChange={(e) => set('itemCount', intOrNull(e.target.value))} className={`${inputClass} w-full text-xs`} />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">총점</span>
            <input type="number" min={1} value={cond.totalScore ?? ''} onChange={(e) => set('totalScore', intOrNull(e.target.value))} className={`${inputClass} w-full text-xs`} />
          </label>
          <div className="col-span-4 space-y-1">
            <span className="text-[11px] text-slate-500">문항 유형</span>
            <MultiToggle
              label="문항 유형"
              value={cond.questionTypes}
              options={QUESTION_TYPES.map((q) => ({ value: q, label: QUESTION_TYPE_LABEL[q] }))}
              onChange={(v) => set('questionTypes', v)}
            />
          </div>
          <label className="col-span-2 space-y-1">
            <span className="text-[11px] text-slate-500">목표 정답률 (%)</span>
            <input
              type="number"
              min={5}
              max={95}
              step={5}
              value={cond.targetCorrectRate !== null ? Math.round(cond.targetCorrectRate * 100) : ''}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                set('targetCorrectRate', Number.isFinite(n) && n > 0 ? Math.min(95, Math.max(5, n)) / 100 : null);
              }}
              placeholder="지정 안 함"
              className={`${inputClass} w-full text-xs`}
            />
          </label>
        </div>
      </section>

      <section className="space-y-2 border border-slate-200 rounded-lg p-3">
        <div className="font-semibold text-sm text-slate-700">지식 검색 기본 범위</div>
        <div className="text-xs text-slate-500">에이전트가 따로 정하지 않은 항목은 이 값을 물려받습니다.</div>
        <KnowledgeScopeFields value={scope} onChange={setScope} categoryLabelIds={labelIds} fields={['perSource']} />
      </section>

      <ErrorBanner message={error} />
      <div className="flex items-center gap-2">
        {initial && (
          <ConfirmButton
            label="카테고리 삭제"
            confirmLabel={initial.agentCount > 0 ? `에이전트 ${initial.agentCount}개가 쓰는 중 — 정말 삭제` : '정말 삭제'}
            onConfirm={() => remove.mutate()}
            disabled={remove.isPending}
          />
        )}
        <div className="ml-auto flex gap-2">
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={!name.trim() || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? '저장 중…' : initial ? '저장' : '카테고리 만들기'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function CategoryFormModal({
  open,
  onClose,
  editing = null,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing?: Category | null;
  onSaved?: (c: Category) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={editing ? `카테고리 설정 · ${editing.name}` : '새 카테고리'} width="max-w-2xl">
      <CategoryForm key={editing ? `${editing.id}-${editing.updatedAt}` : 'new'} initial={editing} onClose={onClose} onSaved={onSaved} />
    </Modal>
  );
}
