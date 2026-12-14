import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import type { AssembledPreview as AssembledPreviewData, ContextLayer } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Chip, ErrorBanner, Loading, Modal } from '../../components/ui';
import { num } from '../../lib/format';
import { CONTEXT_LAYER_CODE, CONTEXT_LAYER_LABEL, CONTEXT_LAYER_SCOPE, CONTEXT_LAYER_TONE } from '../../lib/labels';
import type { SnapshotInfo } from '../../lib/snapshot';

/** L0~L3 배지 (30px, mono) */
export function LayerBadge({ layer, className }: { layer: ContextLayer; className?: string }) {
  return (
    <span
      aria-label={`${CONTEXT_LAYER_CODE[layer]} ${CONTEXT_LAYER_LABEL[layer]}`}
      className={clsx(
        'inline-flex items-center justify-center w-[30px] h-[30px] rounded-lg font-mono text-xs font-semibold shrink-0',
        CONTEXT_LAYER_TONE[layer],
        className,
      )}
    >
      {CONTEXT_LAYER_CODE[layer]}
    </span>
  );
}

/** 조립 미리보기 행 — 층 배지 · 이름 vN · 토큰 · 캐시 적중/재기록 · 공유 범위 */
export function AssembledRows({
  preview,
  snapshot = null,
  showScope = true,
}: {
  preview: AssembledPreviewData;
  snapshot?: SnapshotInfo | null;
  showScope?: boolean;
}) {
  const blocks = preview.blocks ?? [];
  return (
    <div className="space-y-1.5">
      {blocks.length === 0 && <div className="text-xs text-slate-400">조립된 컨텍스트가 없습니다.</div>}
      {blocks.map((b, i) => {
        // 스냅샷에 캐시 기록이 있으면 그걸, 없으면 블록의 cacheBreak 로 판정
        const rewritten = snapshot ? snapshot.rewritten && b.cacheBreak : b.cacheBreak;
        return (
          <div key={`${b.layer}-${i}`} className="flex items-center gap-2.5 text-sm">
            <LayerBadge layer={b.layer} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-800 truncate">{b.name}</span>
                <span className="text-xs text-slate-400 shrink-0">v{b.version}</span>
              </div>
              {showScope && <div className="text-[11px] text-slate-400">{CONTEXT_LAYER_SCOPE[b.layer]}</div>}
            </div>
            <span className="text-xs text-slate-500 tabular-nums shrink-0">{num(b.tokens)} 토큰</span>
            <Chip className={rewritten ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}>{rewritten ? '재기록' : '캐시 적중'}</Chip>
          </div>
        );
      })}
      {blocks.length > 0 && (
        <div className="flex justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
          <span>합계</span>
          <span className="tabular-nums">{num(preview.totalTokens)} 토큰</span>
        </div>
      )}
    </div>
  );
}

/** 조립 원문 — RulePreviewView 의 어두운 pre 스타일 */
export function RawContextModal({ agentId, open, onClose }: { agentId: string | null; open: boolean; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['agent-context-raw', agentId],
    queryFn: () => api.agentContextRaw(agentId!),
    enabled: open && !!agentId,
  });
  const blocks = query.data?.blocks ?? [];
  return (
    <Modal open={open} onClose={onClose} title="조립 원문" width="max-w-3xl">
      <div className="space-y-3">
        <p className="text-xs text-slate-500">이 에이전트의 요청에 실제로 붙는 시스템 컨텍스트입니다 (L0 공통 → L1 역할 → L2 카테고리 → L3 개별·메모 순).</p>
        {query.isLoading && <Loading label="원문을 읽는 중…" />}
        <ErrorBanner message={query.error ? errorMessage(query.error) : null} onRetry={() => query.refetch()} />
        {blocks.map((b, i) => (
          <div key={`${b.layer}-${i}`} className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <LayerBadge layer={b.layer} className="w-6 h-6 text-[10px]" />
              {CONTEXT_LAYER_LABEL[b.layer]}
            </div>
            <pre className="text-xs bg-slate-900 text-slate-100 rounded-lg p-3 overflow-auto max-h-[40vh] whitespace-pre-wrap break-words">{b.text}</pre>
          </div>
        ))}
        {!query.isLoading && !query.error && blocks.length === 0 && <div className="text-sm text-slate-400">조립된 원문이 없습니다.</div>}
      </div>
    </Modal>
  );
}
