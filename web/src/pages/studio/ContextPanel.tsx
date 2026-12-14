import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { AgentSummary } from '../../api/types';
import { Button, ErrorBanner, Loading } from '../../components/ui';
import { num } from '../../lib/format';
import { useAgent } from '../../lib/queries';
import { readSnapshot } from '../../lib/snapshot';
import { AssembledRows, RawContextModal } from '../agents/AssembledPreview';

/** 세션 오른쪽 "컨텍스트" 탭 — 이 에이전트에 조립되는 층과 캐시 상태 */
export function ContextPanel({ agent, contextSnapshot }: { agent: AgentSummary; contextSnapshot: Record<string, unknown> | null }) {
  const navigate = useNavigate();
  const [rawOpen, setRawOpen] = useState(false);
  const preview = useQuery({ queryKey: ['agent-context', agent.id], queryFn: () => api.agentContext(agent.id), staleTime: 15_000 });
  const detail = useAgent(agent.id);
  const snapshot = readSnapshot(contextSnapshot);
  const editTarget = detail.data?.context.L3?.contextId ?? detail.data?.context.L2?.contextId ?? null;

  return (
    <div className="space-y-3">
      <div className="text-xs text-slate-500">
        공통 › 역할 › 카테고리 › 개별 순으로 조립됩니다. 층을 바꾸면 다음 턴부터 적용되고 그 층 이후 캐시가 새로 쓰입니다.
      </div>
      {preview.isLoading && <Loading />}
      <ErrorBanner message={preview.error ? errorMessage(preview.error) : null} onRetry={() => preview.refetch()} />
      {preview.data && <AssembledRows preview={preview.data} snapshot={snapshot} />}
      {snapshot && (
        <div className="text-[11px] text-slate-400 tabular-nums">
          마지막 턴 캐시 읽기 {num(snapshot.cacheRead)} · 쓰기 {num(snapshot.cacheWrite)} 토큰
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <Button size="xs" disabled={!editTarget} onClick={() => editTarget && navigate(`/common/contexts/${editTarget}`)}>
          컨텍스트 열기
        </Button>
        <Button size="xs" onClick={() => navigate(`/agents/${agent.id}`)}>
          에이전트 설정
        </Button>
        <Button size="xs" variant="text" onClick={() => setRawOpen(true)}>
          조립 원문 보기
        </Button>
      </div>
      <RawContextModal agentId={agent.id} open={rawOpen} onClose={() => setRawOpen(false)} />
    </div>
  );
}
