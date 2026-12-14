import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { AgentSummary, AgentType, ConversationSummary } from '../../api/types';
import { AgentNumber, AgentTypeChip, SessionBadge } from '../../components/agents';
import { LabelList } from '../../components/LabelBadge';
import { Page } from '../../components/Layout';
import { Button, Card, Chip, Empty, ErrorBanner, Loading, PageHeader, Spinner, inputClass } from '../../components/ui';
import { relTime, usd } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';
import { AGENT_TYPES, AGENT_TYPE_LABELS, MODEL_LABEL } from '../../lib/labels';
import { useAgents, useCategories } from '../../lib/queries';
import { LAST_AGENT_KEY, writeLocal } from '../../lib/storage';
import { AgentFormModal } from './AgentFormModal';

type Sort = 'updated' | 'seq' | 'name' | 'sessions' | 'cost';
const SORT_LABEL: Record<Sort, string> = { updated: '최근 수정', seq: '번호', name: '이름', sessions: '세션 많은 순', cost: '비용 많은 순' };

function sortAgents(list: AgentSummary[], sort: Sort): AgentSummary[] {
  const out = [...list];
  switch (sort) {
    case 'seq':
      return out.sort((a, b) => a.seq - b.seq);
    case 'name':
      return out.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    case 'sessions':
      return out.sort((a, b) => b.sessionCount - a.sessionCount);
    case 'cost':
      return out.sort((a, b) => b.costUsd - a.costUsd);
    default:
      return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }
}

function AgentCard({
  agent,
  sessions,
  onOpenSession,
  onSettings,
  opening,
}: {
  agent: AgentSummary;
  sessions: ConversationSummary[];
  onOpenSession: () => void;
  onSettings: () => void;
  opening: boolean;
}) {
  const navigate = useNavigate();
  const recent = sessions.slice(0, 4);
  return (
    <Card className="p-4 space-y-2.5">
      <div className="flex items-center gap-2">
        <AgentNumber seq={agent.seq} type={agent.type} size="lg" />
        <button type="button" className="font-semibold text-slate-800 hover:text-indigo-700 truncate text-left" onClick={() => navigate(`/agents/${agent.id}`)}>
          {agent.name}
        </button>
        <AgentTypeChip type={agent.type} />
        {agent.status === 'ARCHIVED' && <Chip className="bg-slate-100 text-slate-500">보관됨</Chip>}
        {agent.runningSessionIds.length > 0 && (
          <span title="답변 생성 중" className="inline-flex">
            <Spinner className="text-indigo-500" />
          </span>
        )}
        <div className="ml-auto flex gap-1 shrink-0">
          <Button size="xs" onClick={onOpenSession} disabled={opening}>
            세션 열기
          </Button>
          <Button size="xs" variant="text" onClick={onSettings}>
            설정
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1 items-center">
        {agent.category ? (
          <>
            <Chip className="bg-white text-slate-600 border border-slate-300">카테고리 · {agent.category.name}</Chip>
            <LabelList labels={agent.category.labels} max={4} />
          </>
        ) : (
          <Chip className="bg-slate-100 text-slate-400">카테고리 없음</Chip>
        )}
      </div>
      <div className="text-xs text-slate-500 tabular-nums">
        컨텍스트 {agent.contextLayers}층 · 메모 {agent.memoCount} · 세션 {agent.sessionCount} · 모델{' '}
        {agent.model ? MODEL_LABEL[agent.model] ?? agent.model : '기본'}
        {agent.effort ? ` · ${agent.effort}` : ''} · {usd(agent.costUsd)}
      </div>
      <div className="border-t border-slate-100 pt-2 space-y-0.5">
        {recent.length === 0 && <div className="text-xs text-slate-400 py-1">아직 세션이 없습니다</div>}
        {recent.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => navigate(`/sessions/${s.id}`)}
            className="w-full flex items-center gap-2 text-left text-xs px-1.5 py-1 rounded hover:bg-slate-50"
          >
            <SessionBadge seq={s.agentSeq ?? agent.seq} no={s.sessionNo} />
            <span className="flex-1 truncate text-slate-700">{s.title}</span>
            <span className="text-slate-400 shrink-0">{s.currentVersion ? `v${s.currentVersion}` : '대화만'}</span>
            <span className="text-slate-400 shrink-0">{relTime(s.updatedAt)}</span>
          </button>
        ))}
        {sessions.length > recent.length && (
          <button type="button" className="text-[11px] text-indigo-600 hover:underline px-1.5" onClick={() => navigate(`/agents/${agent.id}`)}>
            세션 {sessions.length}개 모두 보기
          </button>
        )}
      </div>
    </Card>
  );
}

export default function AgentsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [type, setType] = useState<AgentType | ''>('');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState<Sort>('updated');
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<{ editId: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dq = useDebounced(q);

  const { data: categories = [] } = useCategories();
  const query = useAgents({ status: showArchived ? 'ARCHIVED' : 'ACTIVE', q: dq || undefined, categoryId: categoryId || undefined, type });
  const conversations = useQuery({ queryKey: ['conversations', 'all'], queryFn: () => api.conversations(), staleTime: 15_000 });
  const byAgent = useMemo(() => {
    const map = new Map<string, ConversationSummary[]>();
    for (const c of conversations.data ?? []) {
      if (!c.agentId) continue;
      map.set(c.agentId, [...(map.get(c.agentId) ?? []), c]);
    }
    return map;
  }, [conversations.data]);
  const list = useMemo(() => sortAgents(query.data ?? [], sort), [query.data, sort]);

  const openSession = useMutation({
    mutationFn: async (a: AgentSummary) => {
      writeLocal(LAST_AGENT_KEY, a.id);
      if (a.lastSession) return a.lastSession.id;
      const s = await api.createSession(a.id);
      return s.id;
    },
    onSuccess: (id) => navigate(`/sessions/${id}`),
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <Page wide>
      <PageHeader
        title="에이전트"
        sub="제작자·채점자 단위로 컨텍스트(공통 › 제작/채점 › 카테고리 › 개별)와 지식 범위를 묶어 두고, 그 아래 세션을 엽니다"
        actions={
          <>
            <Button variant="text" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? '활성 보기' : '보관됨 보기'}
            </Button>
            <Button variant="primary" onClick={() => setForm({ editId: null })}>
              + 새 에이전트
            </Button>
          </>
        }
      />
      <Card className="p-3 flex flex-wrap gap-2 items-center">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 검색" aria-label="이름 검색" className={`${inputClass} w-56`} />
        <select value={type} onChange={(e) => setType(e.target.value as AgentType | '')} className={inputClass} aria-label="타입">
          <option value="">모든 타입</option>
          {AGENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {AGENT_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass} aria-label="카테고리">
          <option value="">모든 카테고리</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${inputClass} ml-auto`} aria-label="정렬">
          {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
            <option key={s} value={s}>
              {SORT_LABEL[s]}
            </option>
          ))}
        </select>
      </Card>
      <ErrorBanner message={error ?? (query.error ? errorMessage(query.error) : null)} onRetry={query.error ? () => query.refetch() : undefined} />
      {query.isLoading ? (
        <Loading />
      ) : list.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <Empty>
            {showArchived || dq || type || categoryId
              ? '조건에 맞는 에이전트가 없습니다.'
              : '아직 에이전트가 없습니다 — 공통 › 카테고리를 만들고 첫 에이전트를 만들어 보세요'}
          </Empty>
          {!showArchived && !dq && !type && !categoryId && (
            <div className="flex justify-center gap-2">
              <Button onClick={() => navigate('/common/categories')}>카테고리 만들기</Button>
              <Button variant="primary" onClick={() => setForm({ editId: null })}>
                + 새 에이전트
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {list.map((a) => (
            <AgentCard
              key={a.id}
              agent={a}
              sessions={byAgent.get(a.id) ?? []}
              opening={openSession.isPending && openSession.variables?.id === a.id}
              onOpenSession={() => openSession.mutate(a)}
              onSettings={() => setForm({ editId: a.id })}
            />
          ))}
        </div>
      )}
      <AgentFormModal open={form !== null} editId={form?.editId ?? null} onClose={() => setForm(null)} />
    </Page>
  );
}
