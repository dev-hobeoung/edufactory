import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import type { Category } from '../../api/types';
import { AgentNumber } from '../../components/agents';
import { scopeSummary } from '../../components/knowledge';
import { LabelList } from '../../components/LabelBadge';
import { Button, Card, Chip, ErrorBanner, Loading, inputClass } from '../../components/ui';
import { num } from '../../lib/format';
import { useAgents, useCategories, useLabels } from '../../lib/queries';
import { conditionsLabel } from '../studio/TurnView';
import { CategoryFormModal } from './CategoryFormModal';

export function CategoriesTab() {
  const navigate = useNavigate();
  const query = useCategories();
  const { data: agents = [] } = useAgents();
  const { data: labels = [] } = useLabels();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ editing: Category | null } | null>(null);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = query.data ?? [];
    return needle ? all.filter((c) => `${c.name} ${c.labels.map((l) => l.name).join(' ')}`.toLowerCase().includes(needle)) : all;
  }, [query.data, q]);

  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-center">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="카테고리·라벨 검색" aria-label="카테고리 검색" className={`${inputClass} w-64`} />
        <span className="text-xs text-slate-400">{list.length}개</span>
      </div>
      <ErrorBanner message={query.error ? errorMessage(query.error) : null} onRetry={() => query.refetch()} />
      {query.isLoading ? (
        <Loading />
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {list.map((c) => {
            const members = agents.filter((a) => a.category?.id === c.id);
            const cond = conditionsLabel(c.defaultConditions, labels);
            return (
              <Card key={c.id} className="p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="font-semibold text-slate-800 truncate">{c.name}</div>
                  {c.status === 'ARCHIVED' && <Chip className="bg-slate-100 text-slate-500">보관됨</Chip>}
                  <div className="ml-auto flex gap-1 shrink-0">
                    <Button size="xs" onClick={() => navigate(`/common/contexts/${c.contextId}`)}>
                      컨텍스트
                    </Button>
                    <Button size="xs" variant="text" onClick={() => setForm({ editing: c })}>
                      설정
                    </Button>
                  </div>
                </div>
                {c.labels.length > 0 ? <LabelList labels={c.labels} /> : <div className="text-xs text-slate-400">라벨 집합 없음</div>}
                {c.description && <div className="text-xs text-slate-500">{c.description}</div>}
                <dl className="text-xs space-y-0.5">
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-slate-400">L2 컨텍스트</dt>
                    <dd className="text-slate-700 tabular-nums">
                      v{c.activeVersion} 활성 · {num(c.tokenCount)} 토큰
                    </dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-slate-400">기본 조건</dt>
                    <dd className="text-slate-700 truncate" title={cond.join(' · ')}>
                      {cond.length ? cond.join(' · ') : '없음'}
                    </dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-slate-400">지식 범위</dt>
                    <dd className="text-slate-700 truncate" title={scopeSummary(c.knowledgeScope, labels)}>
                      {scopeSummary(c.knowledgeScope, labels)}
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-1.5 items-center pt-1 border-t border-slate-100">
                  <span className="text-[11px] text-slate-400">에이전트 {c.agentCount}</span>
                  {members.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => navigate(`/agents/${a.id}`)}
                      className="inline-flex items-center gap-1 text-xs text-slate-700 hover:text-indigo-700"
                    >
                      <AgentNumber seq={a.seq} type={a.type} />
                      {a.name}
                    </button>
                  ))}
                </div>
              </Card>
            );
          })}
          <button
            type="button"
            onClick={() => setForm({ editing: null })}
            className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-sm text-slate-500 hover:border-indigo-400 hover:text-indigo-700 min-h-[140px]"
          >
            + 새 카테고리
          </button>
        </div>
      )}
      <CategoryFormModal open={form !== null} editing={form?.editing ?? null} onClose={() => setForm(null)} />
    </div>
  );
}
