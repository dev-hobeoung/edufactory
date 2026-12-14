import clsx from 'clsx';
import type { AgentType } from '../api/types';
import { AGENT_TYPE_LABELS, AGENT_TYPE_TONE } from '../lib/labels';
import { Chip } from './ui';

/** 1~50 은 원문자(①…㊿), 그 밖은 "(n)" */
export function circled(n: number | null | undefined): string {
  if (n === null || n === undefined) return '';
  if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCharCode(0x32b1 + n - 36);
  return `(${n})`;
}

/** "① 이름" — 제목·칩에 쓰는 에이전트 표기 */
export function agentTitle(seq: number | null | undefined, name: string | null | undefined): string {
  return [circled(seq), name ?? ''].filter(Boolean).join(' ');
}

/** 번호 배지 — 제작자 slate, 채점자 purple */
export function AgentNumber({
  seq,
  type,
  size = 'sm',
  className,
}: {
  seq: number;
  type: AgentType | null;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0 tabular-nums',
        size === 'sm' ? 'w-[18px] h-[18px] text-[11px]' : 'w-7 h-7 text-sm',
        type === 'GRADER' ? 'bg-purple-700' : 'bg-slate-800',
        className,
      )}
    >
      {seq}
    </span>
  );
}

export function AgentTypeChip({ type }: { type: AgentType }) {
  return <Chip className={AGENT_TYPE_TONE[type]}>{AGENT_TYPE_LABELS[type]}</Chip>;
}

/** 세션 번호 "N-M" (에이전트 번호-세션 번호) */
export function SessionBadge({ seq, no, className }: { seq: number | null; no: number | null; className?: string }) {
  if (seq === null || no === null) return null;
  return (
    <span className={clsx('font-mono text-[11px] text-slate-500 bg-slate-100 rounded px-1 shrink-0 tabular-nums', className)}>
      {seq}-{no}
    </span>
  );
}

/** 에이전트 이름 칩 (outline) — 대화 헤더·결과물 표 */
export function AgentChip({ seq, name, className }: { seq: number | null; name: string | null; className?: string }) {
  if (!name) return null;
  return <Chip className={clsx('bg-white text-slate-700 border border-slate-300', className)}>{agentTitle(seq, name)}</Chip>;
}
