import clsx from 'clsx';
import { useEffect, useMemo, useState } from 'react';
import type { AgentSummary, ConversationSummary } from '../../api/types';
import { AgentNumber, AgentTypeChip, SessionBadge, agentTitle } from '../../components/agents';
import { Button, Segmented, Spinner, inputClass } from '../../components/ui';
import { AGENT_TYPE_LABELS } from '../../lib/labels';
import { relTime } from '../../lib/format';

type Tab = 'active' | 'archived';

const UNASSIGNED = '__none__';

/** 세션 왼쪽 기둥 — 에이전트별로 묶은 세션 목록 */
export function SessionTree({
  agents,
  agentId,
  onAgentChange,
  items,
  archivedItems,
  activeId,
  runningIds,
  onSelect,
  onNew,
  creating,
  onRename,
  onArchive,
  onShowArchived,
  onUnarchive,
  onDelete,
  loading,
}: {
  agents: AgentSummary[];
  /** 새 세션을 열 에이전트 */
  agentId: string | null;
  onAgentChange: (id: string) => void;
  items: ConversationSummary[];
  /** 보관한 세션 — 보관됨 탭을 처음 열 때 읽는다 (null = 아직 안 읽음) */
  archivedItems: ConversationSummary[] | null;
  activeId: string | null;
  /** 답변을 만들고 있는 세션 */
  runningIds: string[];
  onSelect: (id: string) => void;
  onNew: () => void;
  creating: boolean;
  onRename: (id: string, title: string) => void;
  onArchive: (id: string) => void;
  onShowArchived: () => void;
  onUnarchive: (id: string) => void;
  /** 완전 삭제 (결과물은 남는다) */
  onDelete: (id: string) => void;
  loading: boolean;
}) {
  const [tab, setTab] = useState<Tab>('active');
  const [q, setQ] = useState('');
  /** 삭제 확인 대기 중인 세션 — 3초 안에 한 번 더 눌러야 지운다 */
  const [armed, setArmed] = useState<string | null>(null);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const archivedTab = tab === 'archived';
  const shown = archivedTab ? (archivedItems ?? []) : items;
  const listLoading = archivedTab ? archivedItems === null : loading;
  const [editing, setEditing] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  /** 에이전트 번호순 묶음 — 세션이 없는 에이전트는 선택된 것만 보인다 */
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? shown.filter((c) => c.title.toLowerCase().includes(needle) || (c.agentName ?? '').toLowerCase().includes(needle))
      : shown;
    const byAgent = new Map<string, ConversationSummary[]>();
    for (const c of filtered) {
      const key = c.agentId ?? UNASSIGNED;
      byAgent.set(key, [...(byAgent.get(key) ?? []), c]);
    }
    const sorted = [...agents].sort((a, b) => a.seq - b.seq);
    const out: { key: string; agent: AgentSummary | null; sessions: ConversationSummary[]; fallback: ConversationSummary | null }[] = [];
    for (const a of sorted) {
      const sessions = byAgent.get(a.id) ?? [];
      if (sessions.length === 0 && (needle || archivedTab || a.id !== agentId)) continue;
      out.push({ key: a.id, agent: a, sessions, fallback: null });
      byAgent.delete(a.id);
    }
    // 목록에 없는(보관된) 에이전트의 세션은 세션의 에이전트 정보로 머리를 만든다
    for (const [key, sessions] of byAgent) {
      if (key === UNASSIGNED) continue;
      out.push({ key, agent: null, sessions, fallback: sessions[0] });
    }
    const none = byAgent.get(UNASSIGNED);
    if (none?.length) out.push({ key: UNASSIGNED, agent: null, sessions: none, fallback: null });
    return out;
  }, [shown, q, agents, agentId, archivedTab]);

  const commitRename = (id: string) => {
    const t = draftTitle.trim();
    if (t) onRename(id, t);
    setEditing(null);
  };

  const sortedAgents = [...agents].sort((a, b) => a.seq - b.seq);

  return (
    <div className="w-60 xl:w-72 shrink-0 border-r border-slate-200 bg-white flex flex-col min-h-0">
      <div className="p-3 space-y-2">
        <Button variant="primary" className="w-full py-2" onClick={onNew} disabled={creating}>
          {creating ? <Spinner /> : null}+ 새 세션
        </Button>
        <select
          value={agentId ?? ''}
          onChange={(e) => onAgentChange(e.target.value)}
          aria-label="세션을 열 에이전트"
          className={`${inputClass} w-full text-xs py-1.5 px-2`}
        >
          {sortedAgents.length === 0 && <option value="">에이전트 없음</option>}
          {sortedAgents.map((a) => (
            <option key={a.id} value={a.id}>
              {agentTitle(a.seq, a.name)} · {AGENT_TYPE_LABELS[a.type]}
            </option>
          ))}
        </select>
      </div>
      <div className="px-3 pb-2">
        <Segmented<Tab>
          label="세션 목록"
          value={tab}
          onChange={(t) => {
            setTab(t);
            setArmed(null);
            if (t === 'archived') onShowArchived();
          }}
          options={[
            { value: 'active', label: '세션' },
            { value: 'archived', label: archivedItems ? `보관됨 ${archivedItems.length}` : '보관됨' },
          ]}
        />
      </div>
      <div className="px-3 pb-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="세션 검색"
          aria-label="세션 검색"
          className={`${inputClass} w-full text-xs py-1.5 px-2.5`}
        />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5 text-sm">
        {listLoading && shown.length === 0 && <div className="text-xs text-slate-400 px-2 py-4">불러오는 중…</div>}
        {!listLoading && groups.length === 0 && (
          <div className="text-xs text-slate-400 px-2 py-4">
            {q ? '검색 결과가 없습니다' : archivedTab ? '보관한 세션이 없습니다' : '아직 세션이 없습니다'}
          </div>
        )}
        {groups.map((g) => {
          const seq = g.agent?.seq ?? g.fallback?.agentSeq ?? null;
          const type = g.agent?.type ?? g.fallback?.agentType ?? null;
          const name = g.agent?.name ?? g.fallback?.agentName ?? null;
          return (
            <div key={g.key}>
              {g.key === UNASSIGNED ? (
                <div className="text-[11px] text-slate-500 px-3 pt-3 pb-1">이관 · 미분류</div>
              ) : (
                <div className="px-2 pt-3 pb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {seq !== null && <AgentNumber seq={seq} type={type} />}
                    <span className="font-semibold text-slate-800 truncate">{name ?? '(에이전트)'}</span>
                    {type && <AgentTypeChip type={type} />}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                    {g.agent
                      ? `${g.agent.category?.name ?? '카테고리 없음'} · 세션 ${g.agent.sessionCount} · 메모 ${g.agent.memoCount}`
                      : `세션 ${g.sessions.length}`}
                  </div>
                </div>
              )}
              {g.sessions.length === 0 && <div className="text-[11px] text-slate-400 px-3 py-1.5">아직 세션이 없습니다 — 위에서 열어 보세요</div>}
              {g.sessions.map((c) => {
                const active = c.id === activeId;
                return (
                  <div
                    key={c.id}
                    className={clsx('group px-2.5 py-2 rounded-lg cursor-pointer', active ? 'bg-indigo-50 text-indigo-900' : 'hover:bg-slate-50')}
                    onClick={() => editing !== c.id && onSelect(c.id)}
                  >
                    {editing === c.id ? (
                      <input
                        autoFocus
                        value={draftTitle}
                        aria-label="세션 이름"
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onBlur={() => commitRename(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(c.id);
                          if (e.key === 'Escape') setEditing(null);
                        }}
                        className={`${inputClass} w-full text-xs py-1 px-2`}
                      />
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <SessionBadge seq={c.agentSeq} no={c.sessionNo} />
                        {runningIds.includes(c.id) && (
                          <span title="답변 생성 중" className="shrink-0 inline-flex">
                            <Spinner className="text-indigo-500" />
                          </span>
                        )}
                        <div className={clsx('truncate', active && 'font-medium')}>{c.title}</div>
                      </div>
                    )}
                    <div className="flex items-center gap-1 mt-0.5">
                      <div className={clsx('text-[11px] flex-1 truncate', active ? 'text-indigo-500' : 'text-slate-400')}>
                        {c.currentVersion ? `결과물 v${c.currentVersion}` : '대화만'} · {relTime(c.updatedAt)}
                      </div>
                      {archivedTab ? (
                        <div className={clsx('gap-1 text-[11px] text-slate-400', armed === c.id ? 'flex' : 'hidden group-hover:flex')}>
                          <button
                            type="button"
                            className="hover:text-slate-700"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUnarchive(c.id);
                            }}
                          >
                            복원
                          </button>
                          <button
                            type="button"
                            title="세션 기록을 완전히 지웁니다 (결과물은 남습니다)"
                            className={armed === c.id ? 'text-red-600 font-medium' : 'hover:text-red-600'}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (armed === c.id) {
                                setArmed(null);
                                onDelete(c.id);
                              } else {
                                setArmed(c.id);
                              }
                            }}
                          >
                            {armed === c.id ? '정말 삭제' : '삭제'}
                          </button>
                        </div>
                      ) : (
                        <div className="hidden group-hover:flex gap-1 text-[11px] text-slate-400">
                          <button
                            type="button"
                            className="hover:text-slate-700"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDraftTitle(c.title);
                              setEditing(c.id);
                            }}
                          >
                            이름
                          </button>
                          <button
                            type="button"
                            className="hover:text-slate-700"
                            onClick={(e) => {
                              e.stopPropagation();
                              onArchive(c.id);
                            }}
                          >
                            보관
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
