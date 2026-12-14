import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AgentSummary } from '../api/types';
import { AGENT_TYPE_LABELS } from '../lib/labels';
import { useAgents } from '../lib/queries';
import { LAST_AGENT_KEY, readLocal } from '../lib/storage';
import { agentTitle } from './agents';
import { Button, ErrorBanner, Modal, inputClass } from './ui';

/** 세션을 열 에이전트 고르기 — 에이전트 없이 대화를 만들던 자리마다 쓴다 */
export function AgentPickerModal({
  open,
  onClose,
  onPick,
  title = '어느 에이전트로 세션을 열까요?',
  confirmLabel = '세션 열기',
  busy = false,
  error = null,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (agent: AgentSummary) => void;
  title?: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
}) {
  const { data: agents = [], isLoading } = useAgents();
  const [id, setId] = useState('');
  useEffect(() => {
    if (!open) return;
    const last = readLocal(LAST_AGENT_KEY);
    setId((cur) => cur || (agents.some((a) => a.id === last) ? last! : agents[0]?.id ?? ''));
  }, [open, agents]);
  const picked = agents.find((a) => a.id === id) ?? null;
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md">
      <div className="space-y-3">
        {agents.length === 0 && !isLoading ? (
          <div className="text-sm text-slate-500">
            아직 에이전트가 없습니다.{' '}
            <Link to="/agents" className="text-indigo-600 hover:underline" onClick={onClose}>
              에이전트
            </Link>
            에서 먼저 만들어 주세요.
          </div>
        ) : (
          <select value={id} onChange={(e) => setId(e.target.value)} aria-label="에이전트" className={`${inputClass} w-full`}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {agentTitle(a.seq, a.name)} · {AGENT_TYPE_LABELS[a.type]}
                {a.category ? ` · ${a.category.name}` : ''}
              </option>
            ))}
          </select>
        )}
        {picked && (
          <div className="text-xs text-slate-500">
            컨텍스트 {picked.contextLayers}층 · 세션 {picked.sessionCount} · 메모 {picked.memoCount}
          </div>
        )}
        <ErrorBanner message={error} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" disabled={!picked || busy} onClick={() => picked && onPick(picked)}>
            {busy ? '여는 중…' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
