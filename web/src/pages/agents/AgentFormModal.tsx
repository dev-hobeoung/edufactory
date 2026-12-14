import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import { EMPTY_SCOPE, type AgentDetail, type AgentType, type KnowledgeScope } from '../../api/types';
import { LabelList } from '../../components/LabelBadge';
import { KnowledgeScopeFields } from '../../components/ScopeFields';
import { Button, ErrorBanner, Field, Loading, Modal, Segmented, Toggle, inputClass, textareaClass } from '../../components/ui';
import { num } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import { AGENT_TYPES, AGENT_TYPE_LABELS, EFFORT_OPTIONS, MODEL_LABEL, MODEL_OPTIONS } from '../../lib/labels';
import { useAgent, useAgents, useCategories, useSettings } from '../../lib/queries';
import { useToast } from '../../lib/toast';
import { agentTitle } from '../../components/agents';
import { RawContextModal } from './AssembledPreview';

type FormState = {
  name: string;
  type: AgentType;
  categoryId: string;
  importFrom: string;
  individualContext: string;
  scope: KnowledgeScope;
  customModel: boolean;
  model: string;
  effort: string;
};

function sameSet(a: string[] | null | undefined, b: string[] | null | undefined): boolean {
  const x = [...(a ?? [])].sort();
  const y = [...(b ?? [])].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** 개별 컨텍스트 토큰 수 미리보기 (디바운스) */
function useTokenPreview(text: string) {
  const debounced = useDebounced(text, 500);
  return useQuery({
    queryKey: ['preview-tokens', debounced],
    queryFn: () => api.previewTokens(debounced),
    enabled: debounced.trim().length > 0,
    staleTime: 60_000,
  });
}

function AgentForm({ detail, onClose, onSaved }: { detail: AgentDetail | null; onClose: () => void; onSaved?: (a: AgentDetail) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const { data: categories = [] } = useCategories();
  const { data: agents = [] } = useAgents();
  const edit = !!detail;
  const [f, setF] = useState<FormState>(() => ({
    name: detail?.name ?? '',
    type: detail?.type ?? 'MAKER',
    categoryId: detail?.category?.id ?? '',
    importFrom: '',
    individualContext: '',
    scope: detail?.knowledgeScope.own ?? EMPTY_SCOPE,
    customModel: !!(detail?.model || detail?.effort),
    model: detail?.model ?? MODEL_OPTIONS[0],
    effort: detail?.effort ?? 'medium',
  }));
  const [error, setError] = useState<string | null>(null);
  const [rawOpen, setRawOpen] = useState(false);
  const category = categories.find((c) => c.id === f.categoryId) ?? null;
  const categoryLabelIds = category?.labelIds ?? detail?.category?.labels.map((l) => l.id) ?? null;
  const tokens = useTokenPreview(f.individualContext);
  const cap = settings?.knowledge.contextCaps.l3memo ?? 3000;

  // 카테고리를 고르면 라벨 범위를 그 집합으로 채운다 (직접 바꾼 값은 두고)
  const [prevCategoryLabels, setPrevCategoryLabels] = useState<string[] | null>(null);
  useEffect(() => {
    if (edit) return;
    const next = category?.labelIds ?? null;
    setF((s) => {
      const untouched = !s.scope.labelIds?.length || sameSet(s.scope.labelIds, prevCategoryLabels);
      return untouched ? { ...s, scope: { ...s.scope, labelIds: next && next.length ? [...next] : null } } : s;
    });
    setPrevCategoryLabels(next);
  }, [f.categoryId, categories.length]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['agents'] });
    qc.invalidateQueries({ queryKey: ['contexts'] });
    if (detail) qc.invalidateQueries({ queryKey: ['agent', detail.id] });
  };

  const create = useMutation({
    mutationFn: () =>
      api.createAgent({
        name: f.name.trim(),
        type: f.type,
        categoryId: f.categoryId || null,
        individualContext: f.individualContext,
        knowledgeScope: f.scope,
        model: f.customModel ? f.model : null,
        effort: f.customModel ? f.effort : null,
        importMemoFromAgentId: f.importFrom || null,
        createFirstSession: true,
      }),
    onSuccess: (a) => {
      invalidate();
      toast(`에이전트 ${agentTitle(a.seq, a.name)}을 만들었습니다`);
      onSaved?.(a);
      onClose();
      navigate(a.firstSessionId ? `/sessions/${a.firstSessionId}` : `/agents/${a.id}`);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const update = useMutation({
    mutationFn: () =>
      api.updateAgent(detail!.id, {
        name: f.name.trim(),
        knowledgeScope: f.scope,
        model: f.customModel ? f.model : null,
        effort: f.customModel ? f.effort : null,
      }),
    onSuccess: (a) => {
      invalidate();
      toast('에이전트 설정을 저장했습니다');
      onSaved?.(a);
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const busy = create.isPending || update.isPending;
  const overCap = (tokens.data?.tokens ?? 0) > cap;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-6 gap-3">
        <div className="col-span-3">
          <Field label="이름">
            <input
              autoFocus={!edit}
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="예: 고2 수학 중간고사 제작자"
              className={`${inputClass} w-full`}
            />
          </Field>
        </div>
        <div className="col-span-3 space-y-1">
          <span className="text-xs font-medium text-slate-500">타입{edit && <span className="text-slate-400"> (만든 뒤에는 바꿀 수 없음)</span>}</span>
          <div>
            {edit ? (
              <span className="text-sm text-slate-700">{AGENT_TYPE_LABELS[f.type]}</span>
            ) : (
              <Segmented<AgentType>
                label="타입"
                value={f.type}
                onChange={(t) => setF({ ...f, type: t })}
                options={AGENT_TYPES.map((t) => ({ value: t, label: AGENT_TYPE_LABELS[t] }))}
              />
            )}
          </div>
        </div>
        <div className="col-span-3 space-y-1">
          <span className="text-xs font-medium text-slate-500">카테고리{edit && <span className="text-slate-400"> (컨텍스트 트리에서 바꿉니다)</span>}</span>
          <select
            value={f.categoryId}
            disabled={edit}
            onChange={(e) => setF({ ...f, categoryId: e.target.value })}
            className={`${inputClass} w-full`}
            aria-label="카테고리"
          >
            <option value="">카테고리 없음</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.labels.length ? ` · ${c.labels.map((l) => l.name).join('·')}` : ''}
              </option>
            ))}
          </select>
          {category && <LabelList labels={category.labels} />}
        </div>
        {!edit && (
          <div className="col-span-3">
            <Field label="이전 에이전트 메모 가져오기" hint="같은 일을 하던 에이전트의 메모를 복사해 시작합니다">
              <select value={f.importFrom} onChange={(e) => setF({ ...f, importFrom: e.target.value })} className={`${inputClass} w-full`}>
                <option value="">가져오지 않음</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {agentTitle(a.seq, a.name)} · 메모 {a.memoCount}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </div>

      <section className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-slate-500">개별 컨텍스트 (L3)</span>
          {!edit && f.individualContext.trim() && (
            <span className={`text-[11px] tabular-nums ${overCap ? 'text-red-600' : 'text-slate-400'}`}>
              {tokens.data ? `${num(tokens.data.tokens)} 토큰` : '…'} · 권장 {num(cap)} 이하
            </span>
          )}
        </div>
        {edit ? (
          <div className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
            개별 컨텍스트는{' '}
            {detail?.context.L3 ? (
              <Link to={`/common/contexts/${detail.context.L3.contextId}`} className="text-indigo-600 hover:underline" onClick={onClose}>
                공통 › 컨텍스트
              </Link>
            ) : (
              '공통 › 컨텍스트'
            )}
            에서 버전으로 관리합니다 (현재 v{detail?.context.L3?.version ?? '–'} · {num(detail?.context.L3?.tokenCount ?? 0)} 토큰).
          </div>
        ) : (
          <textarea
            value={f.individualContext}
            onChange={(e) => setF({ ...f, individualContext: e.target.value })}
            rows={6}
            placeholder="이 에이전트만의 지침 — 출제 범위, 문항 스타일, 피해야 할 것 등. 공통·역할·카테고리 컨텍스트 위에 덧붙습니다."
            className={`${textareaClass} text-sm`}
          />
        )}
      </section>

      <section className="space-y-2 border border-slate-200 rounded-lg p-3">
        <div className="font-semibold text-sm text-slate-700">지식 검색 범위</div>
        <div className="text-xs text-slate-500">비운 항목은 카테고리 › 설정 기본값을 따릅니다.</div>
        <KnowledgeScopeFields value={f.scope} onChange={(scope) => setF({ ...f, scope })} categoryLabelIds={categoryLabelIds} />
      </section>

      <section className="space-y-2 border border-slate-200 rounded-lg p-3">
        <div className="flex items-center gap-2">
          <Toggle checked={f.customModel} onChange={(v) => setF({ ...f, customModel: v })} label="모델·Effort 직접 지정" />
          <span className="text-sm text-slate-700">모델·Effort 직접 지정</span>
          {!f.customModel && settings && (
            <span className="text-xs text-slate-400">
              설정 기본값 {MODEL_LABEL[settings.model] ?? settings.model} · {settings.effort}
            </span>
          )}
        </div>
        {f.customModel && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="모델">
              <select value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} className={`${inputClass} w-full`}>
                {MODEL_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {MODEL_LABEL[m] ?? m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="추론 강도 (effort)">
              <select value={f.effort} onChange={(e) => setF({ ...f, effort: e.target.value })} className={`${inputClass} w-full`}>
                {EFFORT_OPTIONS.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </section>

      <ErrorBanner message={error} />
      <div className="flex items-center gap-2">
        <Button variant="text" size="xs" disabled={!edit} title={edit ? undefined : '만든 뒤에 볼 수 있습니다'} onClick={() => setRawOpen(true)}>
          조립 원문 보기
        </Button>
        <div className="ml-auto flex gap-2">
          <Button onClick={onClose}>취소</Button>
          {edit ? (
            <Button variant="primary" disabled={!f.name.trim() || busy} onClick={() => update.mutate()}>
              {busy ? '저장 중…' : '저장'}
            </Button>
          ) : (
            <Button variant="primary" disabled={!f.name.trim() || busy || overCap} onClick={() => create.mutate()}>
              {busy ? '만드는 중…' : '에이전트 만들기 → 첫 세션 열기'}
            </Button>
          )}
        </div>
      </div>
      {edit && <RawContextModal agentId={detail!.id} open={rawOpen} onClose={() => setRawOpen(false)} />}
    </div>
  );
}

/** 에이전트 만들기·설정 모달 — editId 가 있으면 설정 모드 */
export function AgentFormModal({
  open,
  onClose,
  editId = null,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editId?: string | null;
  onSaved?: (a: AgentDetail) => void;
}) {
  const detail = useAgent(open ? editId : null);
  return (
    <Modal open={open} onClose={onClose} title={editId ? '에이전트 설정' : '새 에이전트'} width="max-w-2xl">
      {editId ? (
        detail.data ? (
          <AgentForm key={`${detail.data.id}-${detail.data.updatedAt}`} detail={detail.data} onClose={onClose} onSaved={onSaved} />
        ) : detail.error ? (
          <ErrorBanner message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />
        ) : (
          <Loading />
        )
      ) : (
        <AgentForm key="new" detail={null} onClose={onClose} onSaved={onSaved} />
      )}
    </Modal>
  );
}
