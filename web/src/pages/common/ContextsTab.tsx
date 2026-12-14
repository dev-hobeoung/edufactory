import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage, HttpError } from '../../api/client';
import type { Category, ContextDetail, ContextNode, ContextVersion } from '../../api/types';
import { AgentNumber } from '../../components/agents';
import { LabelList } from '../../components/LabelBadge';
import { Button, Card, Chip, ErrorBanner, Loading, Modal, inputClass, textareaClass } from '../../components/ui';
import { dateTime, num } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import { AGENT_TYPE_LABELS, CONTEXT_LAYER_CODE, CONTEXT_LAYER_LABEL } from '../../lib/labels';
import { useCategories, useContext, useContexts } from '../../lib/queries';
import { useToast } from '../../lib/toast';
import { LayerBadge } from '../agents/AssembledPreview';
import { CategoryFormModal } from './CategoryFormModal';

type Selected = number | 'new';

/** 초안 → 활성 → 지난 버전 순 */
function orderVersions(versions: ContextVersion[]): ContextVersion[] {
  const rank = { DRAFT: 0, ACTIVE: 1, SUPERSEDED: 2 };
  return [...versions].sort((a, b) => rank[a.status] - rank[b.status] || b.version - a.version);
}

// ── 왼쪽 트리 ──

function TreeRow({ node, selected, onSelect }: { node: ContextNode; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={clsx(
        'w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-sm',
        selected ? 'bg-indigo-50 text-indigo-900' : 'hover:bg-slate-50 text-slate-700',
      )}
    >
      {node.layer === 'AGENT' && node.agentSeq !== null ? (
        <AgentNumber seq={node.agentSeq} type={node.role} />
      ) : (
        <span aria-hidden className={clsx('w-1.5 h-1.5 rounded-full shrink-0', selected ? 'bg-indigo-500' : 'bg-slate-400')} />
      )}
      <span className={clsx('flex-1 truncate', selected && 'font-medium')}>{node.name || (node.role ? AGENT_TYPE_LABELS[node.role] : CONTEXT_LAYER_LABEL[node.layer])}</span>
      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
        v{node.activeVersion} 활성 · {num(node.tokenCount)}
        {node.hasDraft && <span className="text-amber-600"> · 초안</span>}
      </span>
    </button>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <div className="text-[11px] text-slate-500 px-2.5 pt-3 pb-1">{children}</div>;
}

// ── 차이 보기 ──

function DiffModal({ contextId, from, to, open, onClose }: { contextId: string; from: number; to: number; open: boolean; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['context-diff', contextId, from, to],
    queryFn: () => api.contextDiff(contextId, from, to),
    enabled: open,
  });
  const lines = query.data?.lines ?? [];
  return (
    <Modal open={open} onClose={onClose} title={`차이 보기 · v${from} → v${to}`} width="max-w-3xl">
      {query.isLoading && <Loading />}
      <ErrorBanner message={query.error ? errorMessage(query.error) : null} onRetry={() => query.refetch()} />
      {query.data && (
        <div className="font-mono text-xs border border-slate-200 rounded-lg overflow-hidden">
          {lines.length === 0 && <div className="px-3 py-2 text-slate-400">차이가 없습니다.</div>}
          {lines.map((l, i) => (
            <div
              key={i}
              className={clsx(
                'px-3 py-0.5 whitespace-pre-wrap break-words flex gap-2',
                l.type === 'add' && 'bg-emerald-50 text-emerald-800',
                l.type === 'del' && 'bg-red-50 text-red-700',
                l.type === 'same' && 'text-slate-500',
              )}
            >
              <span className="w-3 shrink-0 select-none">{l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '}</span>
              <span className="flex-1">{l.text || ' '}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ── 활성화 확인 ──

function ActivateModal({
  detail,
  version,
  open,
  onClose,
  onConfirm,
  busy,
}: {
  detail: ContextDetail;
  version: number;
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const [ack, setAck] = useState(false);
  useEffect(() => {
    if (open) setAck(false);
  }, [open]);
  const wide = detail.layer === 'COMMON' || detail.layer === 'ROLE';
  const affected = detail.usedBy.length;
  const running = detail.usedBy.reduce((a, u) => a + u.runningSessions, 0);
  return (
    <Modal open={open} onClose={onClose} title={`v${version} 활성화`} width="max-w-md">
      <div className="space-y-3 text-sm">
        <div className="bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 text-amber-800 text-xs space-y-1">
          <div className="font-semibold">
            영향: 에이전트 {affected}개 · 진행 중 세션 {running}개
          </div>
          <div>다음 턴부터 적용됩니다. 진행 중 세션의 추론 블록은 서버가 버리고 이어가며(drop_block), 이후 캐시가 새로 쓰입니다. 수정은 모아서 한 번에 활성화하세요.</div>
        </div>
        {wide && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            모든 에이전트에 적용됨을 확인
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={busy || (wide && !ack)} onClick={onConfirm}>
            {busy ? '활성화 중…' : `v${version} 활성화`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ── 편집기 ──

function ContextEditor({
  contextId,
  categories,
  onOpenCategory,
}: {
  contextId: string;
  categories: Category[];
  onOpenCategory: (c: Category) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const query = useContext(contextId);
  const detail = query.data;
  const versions = useMemo(() => orderVersions(detail?.versions ?? []), [detail?.versions]);
  const draft = versions.find((v) => v.status === 'DRAFT') ?? null;
  const activeVersion = detail?.activeVersion ?? null;
  const category = detail?.categoryId ? categories.find((c) => c.id === detail.categoryId) ?? null : null;

  const [selected, setSelected] = useState<Selected | null>(null);
  const [text, setText] = useState('');
  const [loadedText, setLoadedText] = useState<string | null>(null);
  const [changeNote, setChangeNote] = useState('');
  const [diffOpen, setDiffOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 처음에는 초안, 없으면 활성 버전을 고른다
  useEffect(() => {
    if (!detail || selected !== null) return;
    setSelected(draft?.version ?? detail.activeVersion);
  }, [detail, draft?.version, selected]);

  const selectedNum = typeof selected === 'number' ? selected : null;
  const selectedMeta = selectedNum !== null ? versions.find((v) => v.version === selectedNum) ?? null : null;
  const versionQuery = useQuery({
    queryKey: ['context-version', contextId, selectedNum],
    queryFn: () => api.contextVersion(contextId, selectedNum!),
    enabled: selectedNum !== null,
  });
  const editable = selected === 'new' || selectedMeta?.status === 'DRAFT';

  // 초안 내용이 오면 편집 상자를 채운다 (사용자가 고친 뒤에는 덮어쓰지 않음)
  useEffect(() => {
    if (!versionQuery.data || selectedMeta?.status !== 'DRAFT') return;
    const content = versionQuery.data.content ?? '';
    if (loadedText === null || text === loadedText) setText(content);
    setLoadedText(content);
  }, [versionQuery.data, selectedMeta?.status]);

  const dirty = selected === 'new' || (editable && loadedText !== null && text !== loadedText);
  const debouncedText = useDebounced(text, 500);
  const tokens = useQuery({
    queryKey: ['preview-tokens', debouncedText],
    queryFn: () => api.previewTokens(debouncedText),
    enabled: editable && debouncedText.trim().length > 0,
    staleTime: 60_000,
  });
  const tokenCount = editable ? (debouncedText.trim() ? tokens.data?.tokens ?? null : 0) : selectedMeta?.tokenCount ?? null;
  const caps = detail?.caps ?? { limit: 8000, warnAt: 6000 };
  const overLimit = tokenCount !== null && tokenCount > caps.limit;
  const overWarn = tokenCount !== null && tokenCount > caps.warnAt;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['context', contextId] });
    qc.invalidateQueries({ queryKey: ['contexts'] });
    qc.invalidateQueries({ queryKey: ['agents'] });
    qc.invalidateQueries({ queryKey: ['agent-context'] });
    qc.invalidateQueries({ queryKey: ['categories'] });
  };

  const save = useMutation({
    mutationFn: () => api.createContextVersion(contextId, { content: text, changeNote: changeNote.trim() || null }),
    onSuccess: (v) => {
      toast(`v${v.version} 초안으로 저장했습니다`);
      setChangeNote('');
      setLoadedText(v.content ?? text);
      setSelected(v.version);
      setError(null);
      invalidate();
    },
    onError: (e) =>
      setError(e instanceof HttpError && e.code === 'CONTEXT_TOO_LARGE' ? `컨텍스트가 상한(${num(caps.limit)} 토큰)을 넘습니다. 줄여서 다시 저장하세요.` : errorMessage(e)),
  });
  const activate = useMutation({
    mutationFn: (v: number) => api.activateContextVersion(contextId, v),
    onSuccess: (r) => {
      setActivateOpen(false);
      toast(`v${r.activeVersion} 활성화 — 에이전트 ${r.affectedAgents}개 · 진행 중 세션 ${r.runningSessions}개에 다음 턴부터 적용`);
      setError(null);
      invalidate();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const reactivate = useMutation({
    mutationFn: (v: number) => api.reactivateContextVersion(contextId, v),
    onSuccess: (r) => {
      toast(`v${r.activeVersion}을 다시 활성화했습니다 — 에이전트 ${r.affectedAgents}개`);
      setError(null);
      invalidate();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const absorb = useMutation({
    mutationFn: (ruleId: string) => api.absorbRule(contextId, ruleId),
    onSuccess: () => {
      toast('규칙 지침을 컨텍스트 초안으로 옮겼습니다');
      setSelected(null);
      setLoadedText(null);
      invalidate();
      qc.invalidateQueries({ queryKey: ['rules'] });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const startNewDraft = (from: string) => {
    setText(from);
    setLoadedText(null);
    setSelected('new');
  };

  if (query.isLoading) return <Loading />;
  if (!detail)
    return <ErrorBanner message={query.error ? errorMessage(query.error) : '컨텍스트를 찾을 수 없습니다'} onRetry={() => query.refetch()} />;

  const activeMeta = versions.find((v) => v.status === 'ACTIVE') ?? null;
  const canDiff = selectedNum !== null && activeVersion !== null && selectedNum !== activeVersion;
  const running = detail.usedBy.reduce((a, u) => a + u.runningSessions, 0);

  return (
    <div className="flex gap-4 items-start">
      <div className="flex-1 min-w-0 space-y-3">
        <Card className="p-4 space-y-3">
          <div className="flex items-start gap-3 flex-wrap">
            <LayerBadge layer={detail.layer} />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-slate-400">
                {CONTEXT_LAYER_CODE[detail.layer]} {CONTEXT_LAYER_LABEL[detail.layer]}
                {detail.role ? ` · ${AGENT_TYPE_LABELS[detail.role]}` : ''}
              </div>
              <div className="font-semibold text-slate-800 text-lg truncate">{detail.name}</div>
              <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-slate-500">
                {category && <LabelList labels={category.labels} />}
                <Chip className="bg-emerald-50 text-emerald-700">
                  활성 v{detail.activeVersion}
                  {activeMeta?.activatedAt ? ` · ${dateTime(activeMeta.activatedAt)}` : ''}
                </Chip>
                <Chip className={overLimit ? 'bg-red-50 text-red-700' : overWarn ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}>
                  {num(tokenCount ?? detail.tokenCount)} · 상한 {num(caps.limit)} 토큰
                </Chip>
                <Chip className="bg-slate-100 text-slate-600">에이전트 {detail.usedBy.length}개</Chip>
                {detail.agentId && (
                  <Link to={`/agents/${detail.agentId}`} className="text-indigo-600 hover:underline">
                    에이전트 보기
                  </Link>
                )}
              </div>
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {category && (
                <Button size="xs" onClick={() => onOpenCategory(category)}>
                  카테고리 설정
                </Button>
              )}
              <Button size="xs" disabled={!canDiff} title={canDiff ? undefined : '저장된 다른 버전을 고르면 활성 버전과 비교합니다'} onClick={() => setDiffOpen(true)}>
                차이 보기
              </Button>
              <Button size="xs" disabled={!editable || !dirty || overLimit || save.isPending || !text.trim()} onClick={() => save.mutate()}>
                {save.isPending ? '저장 중…' : '새 버전으로 저장'}
              </Button>
              <Button size="xs" variant="primary" disabled={!draft || dirty || activate.isPending} title={dirty ? '먼저 저장하세요' : undefined} onClick={() => setActivateOpen(true)}>
                {draft ? `v${draft.version} 활성화` : '활성화할 초안 없음'}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {selected === 'new' && <span className="px-3 py-1 rounded-full text-xs border bg-indigo-600 text-white border-indigo-600">새 초안 (저장 전)</span>}
            {versions.map((v) => {
              const on = selected === v.version;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelected(v.version);
                    setLoadedText(null);
                  }}
                  className={clsx(
                    'px-3 py-1 rounded-full text-xs border',
                    on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300',
                  )}
                  title={v.changeNote ?? undefined}
                >
                  v{v.version}
                  {v.status === 'DRAFT' ? ' 초안' : v.status === 'ACTIVE' ? ' 활성' : ''}
                </button>
              );
            })}
          </div>

          {editable ? (
            <div className="space-y-1.5">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={18}
                aria-label="컨텍스트 내용"
                placeholder="이 층에서 모든 하위 에이전트가 따를 지침을 마크다운으로 적습니다."
                className={`${textareaClass} text-sm font-mono`}
              />
              <div className="flex items-center gap-2 text-[11px]">
                <span className={clsx('tabular-nums', overLimit ? 'text-red-600 font-semibold' : overWarn ? 'text-amber-700' : 'text-slate-400')}>
                  {tokenCount === null ? '토큰 계산 중…' : `${num(tokenCount)} 토큰`} · 권장 {num(caps.warnAt)} · 상한 {num(caps.limit)}
                </span>
                {overLimit && <span className="text-red-600">상한을 넘어 저장할 수 없습니다.</span>}
                {!overLimit && overWarn && <span className="text-amber-700">권장치를 넘었습니다. 캐시 효율과 비용이 나빠집니다.</span>}
                {selectedMeta?.changeNote && <span className="text-slate-400 ml-auto truncate">변경 메모: {selectedMeta.changeNote}</span>}
              </div>
            </div>
          ) : versionQuery.isLoading ? (
            <Loading />
          ) : (
            <div className="space-y-1.5">
              <pre className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3 whitespace-pre-wrap break-words max-h-[60vh] overflow-y-auto font-mono">
                {versionQuery.data?.content?.trim() || '(비어 있음)'}
              </pre>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                {selectedMeta && (
                  <span>
                    v{selectedMeta.version} · {dateTime(selectedMeta.createdAt)}
                    {selectedMeta.createdBy ? ` · ${selectedMeta.createdBy}` : ''}
                    {selectedMeta.changeNote ? ` · ${selectedMeta.changeNote}` : ''}
                  </span>
                )}
                <span className="ml-auto flex gap-1.5">
                  {selectedMeta?.status === 'SUPERSEDED' && (
                    <Button size="xs" variant="text" disabled={reactivate.isPending} onClick={() => reactivate.mutate(selectedMeta.version)}>
                      이 버전으로 다시 활성화
                    </Button>
                  )}
                  <Button size="xs" onClick={() => startNewDraft(versionQuery.data?.content ?? '')}>
                    이 버전으로 새 초안 만들기
                  </Button>
                </span>
              </div>
            </div>
          )}
          <ErrorBanner message={error} />
        </Card>
      </div>

      <div className="w-[280px] shrink-0 space-y-3">
        <div className="bg-amber-50 border border-amber-100 rounded-lg p-3 text-xs text-amber-800 space-y-1">
          <div className="font-semibold">영향 범위</div>
          <div>
            에이전트 {detail.usedBy.length}개 · 진행 중 세션 {running}개
          </div>
          <div>
            {detail.layer === 'COMMON'
              ? '모든 에이전트가 이 층을 공유합니다.'
              : detail.layer === 'ROLE'
                ? `${detail.role ? AGENT_TYPE_LABELS[detail.role] : '이 역할'} 에이전트 전체가 공유합니다.`
                : detail.layer === 'CATEGORY'
                  ? '이 카테고리의 에이전트가 공유합니다.'
                  : '이 에이전트만 씁니다.'}{' '}
            활성화하면 다음 턴부터 적용되고 이 층 이후 캐시가 새로 쓰입니다.
          </div>
        </div>
        <Card className="p-3 space-y-1.5">
          <div className="text-xs font-semibold text-slate-600">이 컨텍스트를 쓰는 에이전트</div>
          {detail.usedBy.length === 0 && <div className="text-xs text-slate-400">없음</div>}
          {detail.usedBy.map((u) => (
            <Link key={u.agentId} to={`/agents/${u.agentId}`} className="flex items-center gap-1.5 text-xs text-slate-700 hover:text-indigo-700">
              <AgentNumber seq={u.seq} type={detail.role} />
              <span className="flex-1 truncate">{u.name}</span>
              {u.runningSessions > 0 && <Chip className="bg-indigo-50 text-indigo-700">생성 중 {u.runningSessions}</Chip>}
            </Link>
          ))}
        </Card>
        <Card className="p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-600">출처 · 제안</div>
          {detail.suggestions.length === 0 && <div className="text-xs text-slate-400">제안이 없습니다.</div>}
          {detail.suggestions.map((s) => (
            <div key={`${s.type}-${s.id}`} className="text-xs space-y-1 bg-slate-50 rounded-lg p-2">
              <div className="flex items-center gap-1.5">
                <Chip className={s.type === 'rule' ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'}>{s.type === 'rule' ? '규칙' : '인사이트'}</Chip>
              </div>
              <div className="text-slate-600">{s.text}</div>
              {s.type === 'rule' ? (
                <Button size="xs" disabled={absorb.isPending} onClick={() => absorb.mutate(s.id)}>
                  컨텍스트로 옮기기
                </Button>
              ) : (
                <Button size="xs" disabled title="결과물 평가가 쌓이면 열립니다">
                  컨텍스트로 승격 (2단계)
                </Button>
              )}
            </div>
          ))}
        </Card>
        <Card className="p-3 space-y-1.5">
          <div className="text-xs font-semibold text-slate-600">변경 메모</div>
          <input
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value)}
            placeholder="이번 버전에서 바꾼 것"
            aria-label="변경 메모"
            className={`${inputClass} w-full text-xs`}
          />
          <div className="text-[11px] text-slate-400">「새 버전으로 저장」할 때 함께 남습니다.</div>
        </Card>
      </div>

      {canDiff && <DiffModal contextId={contextId} from={activeVersion!} to={selectedNum!} open={diffOpen} onClose={() => setDiffOpen(false)} />}
      {draft && (
        <ActivateModal
          detail={detail}
          version={draft.version}
          open={activateOpen}
          onClose={() => setActivateOpen(false)}
          busy={activate.isPending}
          onConfirm={() => activate.mutate(draft.version)}
        />
      )}
    </div>
  );
}

// ── 탭 ──

export function ContextsTab({ contextId }: { contextId: string | undefined }) {
  const navigate = useNavigate();
  const tree = useContexts();
  const { data: categories = [] } = useCategories();
  const [categoryForm, setCategoryForm] = useState<{ editing: Category | null } | null>(null);
  const t = tree.data;

  // 고른 것이 없으면 공통(L0)부터
  useEffect(() => {
    if (contextId || !t) return;
    const first = t.common?.contextId ?? t.roles[0]?.contextId ?? t.categories[0]?.contextId ?? t.agents[0]?.contextId;
    if (first) navigate(`/common/contexts/${first}`, { replace: true });
  }, [contextId, t]);

  const select = (id: string) => navigate(`/common/contexts/${id}`);

  return (
    <div className="flex gap-4 items-start">
      <Card className="w-[300px] shrink-0 p-2 space-y-0.5">
        <div className="flex items-center justify-between px-1 pt-1">
          <span className="text-xs text-slate-500">컨텍스트 계층</span>
          <Button size="xs" onClick={() => setCategoryForm({ editing: null })}>
            + 카테고리
          </Button>
        </div>
        {tree.isLoading && <Loading />}
        <ErrorBanner message={tree.error ? errorMessage(tree.error) : null} onRetry={() => tree.refetch()} />
        {t && (
          <>
            <SectionLabel>L0 공통</SectionLabel>
            {t.common ? <TreeRow node={t.common} selected={contextId === t.common.contextId} onSelect={() => select(t.common!.contextId)} /> : <div className="text-xs text-slate-400 px-2.5">없음</div>}
            <SectionLabel>L1 역할</SectionLabel>
            {(t.roles ?? []).map((n) => (
              <TreeRow key={n.contextId} node={n} selected={contextId === n.contextId} onSelect={() => select(n.contextId)} />
            ))}
            <SectionLabel>{`L2 카테고리 (${(t.categories ?? []).length})`}</SectionLabel>
            {(t.categories ?? []).length === 0 && <div className="text-xs text-slate-400 px-2.5">카테고리가 없습니다</div>}
            {(t.categories ?? []).map((n) => (
              <TreeRow key={n.contextId} node={n} selected={contextId === n.contextId} onSelect={() => select(n.contextId)} />
            ))}
            <SectionLabel>L3 개별 (에이전트)</SectionLabel>
            {(t.agents ?? []).length === 0 && <div className="text-xs text-slate-400 px-2.5">에이전트가 없습니다</div>}
            {(t.agents ?? []).map((n) => (
              <TreeRow key={n.contextId} node={n} selected={contextId === n.contextId} onSelect={() => select(n.contextId)} />
            ))}
          </>
        )}
      </Card>
      <div className="flex-1 min-w-0">
        {contextId ? (
          <ContextEditor key={contextId} contextId={contextId} categories={categories} onOpenCategory={(c) => setCategoryForm({ editing: c })} />
        ) : (
          !tree.isLoading && <div className="text-sm text-slate-400 py-10 text-center">왼쪽에서 컨텍스트를 고르세요.</div>
        )}
      </div>
      <CategoryFormModal
        open={categoryForm !== null}
        editing={categoryForm?.editing ?? null}
        onClose={() => setCategoryForm(null)}
        onSaved={(c) => {
          if (!categoryForm?.editing) navigate(`/common/contexts/${c.contextId}`);
        }}
      />
    </div>
  );
}
