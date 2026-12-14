import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { AgentDetail, ConversationSummary, DocumentSummary, Memo, MemoKind } from '../../api/types';
import { AgentNumber, AgentTypeChip, SessionBadge, agentTitle } from '../../components/agents';
import { scopeRows } from '../../components/knowledge';
import { LabelList } from '../../components/LabelBadge';
import { Page } from '../../components/Layout';
import { Button, Card, Chip, ConfirmButton, Empty, ErrorBanner, Loading, inputClass, textareaClass } from '../../components/ui';
import { num, relTime, usd } from '../../lib/format';
import { DOC_STATUS_LABEL, DOC_STATUS_TONE, MODEL_LABEL, OUTPUT_KIND_LABEL } from '../../lib/labels';
import { useAgent, useAgents, useLabels, useSettings } from '../../lib/queries';
import { LAST_AGENT_KEY, writeLocal } from '../../lib/storage';
import { useToast } from '../../lib/toast';
import { AgentFormModal } from './AgentFormModal';
import { AssembledRows, RawContextModal } from './AssembledPreview';

const MEMO_KIND_LABEL: Record<MemoKind, string> = { SESSION_SUMMARY: '세션 요약', MANUAL: '직접 추가', IMPORTED: '가져옴' };
const MEMO_KIND_TONE: Record<MemoKind, string> = {
  SESSION_SUMMARY: 'bg-sky-50 text-sky-700',
  MANUAL: 'bg-indigo-50 text-indigo-700',
  IMPORTED: 'bg-slate-100 text-slate-600',
};

function L3Card({ agent }: { agent: AgentDetail }) {
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const l3 = agent.context.L3;
  const version = useQuery({
    queryKey: ['context-version', l3?.contextId, l3?.version],
    queryFn: () => api.contextVersion(l3!.contextId, l3!.version),
    enabled: !!l3,
  });
  const cap = settings?.knowledge.contextCaps.l3memo ?? 3000;
  const memoTokens = agent.memos.filter((m) => m.status === 'ACTIVE').reduce((a, m) => a + m.tokenCount, 0);
  const used = (l3?.tokenCount ?? 0) + memoTokens;
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-center gap-2">
        <div className="font-semibold text-slate-700">개별 컨텍스트 (L3)</div>
        {l3 && (
          <>
            <Chip className="bg-purple-50 text-purple-700">v{l3.version}</Chip>
            {l3.hasDraft && <Chip className="bg-amber-50 text-amber-700">초안 있음</Chip>}
          </>
        )}
        <span className={clsx('text-xs tabular-nums ml-auto', used > cap ? 'text-red-600' : 'text-slate-500')}>
          {num(l3?.tokenCount ?? 0)} + 메모 {num(memoTokens)} / 상한 {num(cap)} 토큰
        </span>
        <Button size="xs" disabled={!l3} onClick={() => l3 && navigate(`/common/contexts/${l3.contextId}`)}>
          편집
        </Button>
      </div>
      {!l3 ? (
        <div className="text-sm text-slate-400">개별 컨텍스트가 없습니다.</div>
      ) : version.isLoading ? (
        <Loading />
      ) : (
        <pre className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3 whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
          {version.data?.content?.trim() || '(비어 있음)'}
        </pre>
      )}
    </Card>
  );
}

function MemoRow({ memo, onChange }: { memo: Memo; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(memo.content);
  const [error, setError] = useState<string | null>(null);
  const patch = useMutation({
    mutationFn: (body: Parameters<typeof api.updateMemo>[2]) => api.updateMemo(memo.agentId, memo.id, body),
    onSuccess: () => {
      setEditing(false);
      setError(null);
      onChange();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteMemo(memo.agentId, memo.id),
    onSuccess: onChange,
    onError: (e) => setError(errorMessage(e)),
  });
  const retired = memo.status === 'RETIRED';
  return (
    <div className={clsx('py-2 space-y-1 group', retired && 'opacity-60')}>
      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        <Chip className={MEMO_KIND_TONE[memo.kind]}>{MEMO_KIND_LABEL[memo.kind]}</Chip>
        {memo.sessionNo !== null && <span className="font-mono text-[11px] text-slate-400">세션 {memo.sessionNo}</span>}
        {memo.pinned && <Chip className="bg-amber-50 text-amber-700">고정</Chip>}
        {retired && <Chip className="bg-slate-100 text-slate-500">꺼짐</Chip>}
        <span className="text-slate-400 tabular-nums">{num(memo.tokenCount)} 토큰 · {relTime(memo.updatedAt)}</span>
        <span className="ml-auto flex gap-1 opacity-60 group-hover:opacity-100">
          <Button size="xs" variant="text" onClick={() => patch.mutate({ pinned: !memo.pinned })}>
            {memo.pinned ? '고정 해제' : '고정'}
          </Button>
          <Button size="xs" variant="text" onClick={() => patch.mutate({ status: retired ? 'ACTIVE' : 'RETIRED' })}>
            {retired ? '켜기' : '끄기'}
          </Button>
          <Button
            size="xs"
            variant="text"
            onClick={() => {
              setText(memo.content);
              setEditing((v) => !v);
            }}
          >
            수정
          </Button>
          <ConfirmButton label="삭제" onConfirm={() => remove.mutate()} disabled={remove.isPending} />
        </span>
      </div>
      {editing ? (
        <div className="space-y-1.5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={`${textareaClass} text-sm`} />
          <div className="flex justify-end gap-1.5">
            <Button size="xs" onClick={() => setEditing(false)}>
              취소
            </Button>
            <Button size="xs" variant="primary" disabled={!text.trim() || patch.isPending} onClick={() => patch.mutate({ content: text.trim() })}>
              저장
            </Button>
          </div>
        </div>
      ) : (
        <div className="text-sm text-slate-700 whitespace-pre-wrap">{memo.content}</div>
      )}
      <ErrorBanner message={error} />
    </div>
  );
}

function MemoCard({ agent, onChange }: { agent: AgentDetail; onChange: () => void }) {
  const { data: agents = [] } = useAgents();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [from, setFrom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api.createMemo(agent.id, { content: text.trim() }),
    onSuccess: () => {
      setText('');
      setAdding(false);
      setError(null);
      onChange();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const importMemos = useMutation({
    mutationFn: () => api.importMemos(agent.id, from),
    onSuccess: () => {
      setFrom('');
      setError(null);
      onChange();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const memos = [...agent.memos].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.updatedAt < b.updatedAt ? 1 : -1));
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-center gap-2">
        <div className="font-semibold text-slate-700">메모</div>
        <span className="text-xs text-slate-400">{memos.length}개 · 고정한 메모는 매 턴 컨텍스트에 들어갑니다</span>
        <Button size="xs" className="ml-auto" onClick={() => setAdding((v) => !v)}>
          + 메모
        </Button>
      </div>
      {adding && (
        <div className="space-y-1.5 bg-slate-50 rounded-lg p-2.5">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="이 에이전트가 기억할 것 (예: 선택지는 항상 5개, 그래프 문항은 2번에 둔다)"
            className={`${textareaClass} text-sm`}
          />
          <div className="flex justify-end gap-1.5">
            <Button size="xs" onClick={() => setAdding(false)}>
              취소
            </Button>
            <Button size="xs" variant="primary" disabled={!text.trim() || create.isPending} onClick={() => create.mutate()}>
              추가
            </Button>
          </div>
        </div>
      )}
      <div className="divide-y divide-slate-100">
        {memos.length === 0 && <Empty>메모가 없습니다. 세션이 끝나면 요약이 쌓이고, 직접 추가할 수도 있습니다.</Empty>}
        {memos.map((m) => (
          <MemoRow key={m.id} memo={m} onChange={onChange} />
        ))}
      </div>
      <div className="flex gap-2 items-center pt-1 border-t border-slate-100">
        <span className="text-xs text-slate-500 shrink-0">다른 에이전트에서 가져오기</span>
        <select value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} text-xs flex-1`} aria-label="가져올 에이전트">
          <option value="">에이전트 선택</option>
          {agents
            .filter((a) => a.id !== agent.id)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {agentTitle(a.seq, a.name)} · 메모 {a.memoCount}
              </option>
            ))}
        </select>
        <Button size="xs" disabled={!from || importMemos.isPending} onClick={() => importMemos.mutate()}>
          가져오기
        </Button>
      </div>
      <ErrorBanner message={error} />
    </Card>
  );
}

function SessionsCard({ agent, sessions, documents, loading }: { agent: AgentDetail; sessions: ConversationSummary[]; documents: DocumentSummary[]; loading: boolean }) {
  const navigate = useNavigate();
  const docByConv = useMemo(() => new Map(documents.filter((d) => d.conversationId).map((d) => [d.conversationId!, d])), [documents]);
  return (
    <Card className="overflow-x-auto">
      <div className="px-4 pt-3 pb-2 font-semibold text-slate-700">세션 {sessions.length}</div>
      {loading ? (
        <Loading />
      ) : sessions.length === 0 ? (
        <Empty>아직 세션이 없습니다.</Empty>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="text-left px-3 py-2 font-medium w-16">번호</th>
              <th className="text-left px-3 py-2 font-medium">제목</th>
              <th className="text-left px-3 py-2 font-medium">결과물</th>
              <th className="text-left px-3 py-2 font-medium">상태</th>
              <th className="text-right px-3 py-2 font-medium">비용</th>
              <th className="text-right px-3 py-2 font-medium">수정</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => {
              const d = docByConv.get(s.id) ?? null;
              const running = agent.runningSessionIds.includes(s.id);
              return (
                <tr key={s.id} className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => navigate(`/sessions/${s.id}`)}>
                  <td className="px-3 py-2">
                    <SessionBadge seq={s.agentSeq ?? agent.seq} no={s.sessionNo} />
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-800">{s.title}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {s.currentVersion
                      ? `${d ? OUTPUT_KIND_LABEL[d.kind] ?? d.kind : s.conditions?.outputKind ? OUTPUT_KIND_LABEL[s.conditions.outputKind] : '결과물'} v${s.currentVersion}`
                      : '대화만'}
                  </td>
                  <td className="px-3 py-2">
                    {running ? (
                      <Chip className="bg-indigo-50 text-indigo-700">생성 중</Chip>
                    ) : d ? (
                      <Chip className={DOC_STATUS_TONE[d.status]}>{DOC_STATUS_LABEL[d.status]}</Chip>
                    ) : (
                      <span className="text-slate-300">–</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{usd(s.costUsd)}</td>
                  <td className="px-3 py-2 text-right text-xs text-slate-500 whitespace-nowrap">{relTime(s.updatedAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export default function AgentDetailPage() {
  const { agentId = '' } = useParams<{ agentId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const query = useAgent(agentId);
  const { data: labels = [] } = useLabels();
  const sessions = useQuery({ queryKey: ['conversations', { agentId }], queryFn: () => api.conversations(undefined, false, agentId) });
  const documents = useQuery({ queryKey: ['documents', 'all'], queryFn: () => api.documents(), staleTime: 30_000 });
  const preview = useQuery({ queryKey: ['agent-context', agentId], queryFn: () => api.agentContext(agentId) });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agent = query.data;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['agent', agentId] });
    qc.invalidateQueries({ queryKey: ['agents'] });
    qc.invalidateQueries({ queryKey: ['agent-context', agentId] });
  };
  const toggleArchive = useMutation({
    mutationFn: () => api.updateAgent(agentId, { status: agent?.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED' }),
    onSuccess: (a) => {
      toast(a.status === 'ARCHIVED' ? '에이전트를 보관했습니다' : '에이전트를 복원했습니다');
      invalidate();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const newSession = useMutation({
    mutationFn: () => api.createSession(agentId),
    onSuccess: (s) => {
      writeLocal(LAST_AGENT_KEY, agentId);
      navigate(`/sessions/${s.id}`);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (query.isLoading) return <Loading />;
  if (!agent)
    return (
      <Page>
        <ErrorBanner message={query.error ? errorMessage(query.error) : '에이전트를 찾을 수 없습니다'} onRetry={() => query.refetch()} />
      </Page>
    );

  const rows = scopeRows(agent.knowledgeScope.effective, agent.knowledgeScope.own, agent.knowledgeScope.inherited, labels);
  const editTarget = agent.context.L3?.contextId ?? agent.context.L2?.contextId ?? null;

  return (
    <Page wide>
      <div className="flex items-start gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          <Link to="/agents" className="text-xs text-slate-400 hover:text-slate-600">
            ← 에이전트
          </Link>
          <h1 className="text-2xl font-bold text-slate-800 mt-0.5 flex items-center gap-2">
            <AgentNumber seq={agent.seq} type={agent.type} size="lg" />
            {agent.name}
          </h1>
          <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-slate-500">
            <AgentTypeChip type={agent.type} />
            {agent.status === 'ARCHIVED' && <Chip className="bg-slate-100 text-slate-500">보관됨</Chip>}
            {agent.category ? (
              <>
                <Chip className="bg-white text-slate-600 border border-slate-300">카테고리 · {agent.category.name}</Chip>
                <LabelList labels={agent.category.labels} />
              </>
            ) : (
              <span>카테고리 없음</span>
            )}
            <span>
              모델 {agent.model ? MODEL_LABEL[agent.model] ?? agent.model : '기본'}
              {agent.effort ? ` · ${agent.effort}` : ''}
            </span>
            <span>세션 {agent.sessionCount} · 메모 {agent.memoCount}</span>
            <span className="tabular-nums">누적 {usd(agent.costUsd)}</span>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button onClick={() => toggleArchive.mutate()} disabled={toggleArchive.isPending}>
            {agent.status === 'ARCHIVED' ? '복원' : '보관'}
          </Button>
          <Button onClick={() => setSettingsOpen(true)}>에이전트 설정</Button>
          <Button variant="primary" onClick={() => newSession.mutate()} disabled={newSession.isPending}>
            + 새 세션
          </Button>
        </div>
      </div>
      <ErrorBanner message={error} />

      <div className="grid xl:grid-cols-[1fr_420px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <L3Card agent={agent} />
          <MemoCard agent={agent} onChange={invalidate} />
          <SessionsCard agent={agent} sessions={sessions.data ?? []} documents={documents.data ?? []} loading={sessions.isLoading} />
        </div>
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="font-semibold text-slate-700">조립 미리보기</div>
            {preview.isLoading && <Loading />}
            <ErrorBanner message={preview.error ? errorMessage(preview.error) : null} onRetry={() => preview.refetch()} />
            {preview.data && <AssembledRows preview={preview.data} />}
            <div className="flex flex-wrap gap-1.5">
              <Button size="xs" disabled={!editTarget} onClick={() => editTarget && navigate(`/common/contexts/${editTarget}`)}>
                컨텍스트 열기
              </Button>
              <Button size="xs" variant="text" onClick={() => setRawOpen(true)}>
                조립 원문 보기
              </Button>
            </div>
          </Card>
          <Card className="p-4 space-y-2">
            <div className="flex items-center gap-2">
              <div className="font-semibold text-slate-700">지식 검색 범위</div>
              <span className="text-[11px] text-slate-400">(카테고리) = 카테고리에서 물려받음</span>
            </div>
            <dl className="text-xs space-y-1">
              {rows.map((r) => (
                <div key={r.key} className="flex gap-2">
                  <dt className="w-24 shrink-0 text-slate-500">{r.label}</dt>
                  <dd className="flex-1 text-slate-700">
                    {r.value}
                    {r.inherited && <span className="text-indigo-600"> (카테고리)</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="p-4 space-y-2">
            <div className="flex items-center gap-2">
              <div className="font-semibold text-slate-700">적용되는 규칙</div>
              <Link to="/common/rules" className="text-xs text-indigo-600 hover:underline ml-auto">
                규칙 관리
              </Link>
            </div>
            {agent.rules.length === 0 ? (
              <div className="text-xs text-slate-400">이 에이전트 조건에 맞는 규칙이 없습니다.</div>
            ) : (
              <ul className="space-y-1">
                {[...agent.rules]
                  .sort((a, b) => b.priority - a.priority)
                  .map((r) => (
                    <li key={r.id} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 truncate">{r.name}</span>
                      <Chip className="bg-slate-100 text-slate-500">P{r.priority}</Chip>
                    </li>
                  ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <AgentFormModal open={settingsOpen} editId={agent.id} onClose={() => setSettingsOpen(false)} />
      <RawContextModal agentId={agent.id} open={rawOpen} onClose={() => setRawOpen(false)} />
    </Page>
  );
}
