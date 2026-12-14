import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { InsightItem, QuestionType } from '../../api/types';
import { Histogram } from '../../components/Histogram';
import { Page } from '../../components/Layout';
import { LabelPicker } from '../../components/pickers';
import { Button, Card, Chip, Empty, ErrorBanner, Loading, PageHeader, Segmented, Stat, inputClass } from '../../components/ui';
import { discTone, num, pct, rateTone } from '../../lib/format';
import { QUESTION_TYPE_LABEL } from '../../lib/labels';
import { useAgents, useCategories } from '../../lib/queries';
import { LAST_AGENT_KEY, readLocal, writeLocal } from '../../lib/storage';
import { agentTitle } from '../../components/agents';

type Band = 'all' | 'low' | 'mid' | 'high';
const BAND_RANGE: Record<Band, { rateMin: number | null; rateMax: number | null }> = {
  all: { rateMin: null, rateMax: null },
  low: { rateMin: null, rateMax: 0.3 },
  mid: { rateMin: 0.3, rateMax: 0.5 },
  high: { rateMin: 0.5, rateMax: null },
};

const intOrNull = (s: string) => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};

/** 문항을 세션에서 비슷하게 만들어 달라는 요청 문장 */
function prefillFor(it: InsightItem): string {
  const preview = it.preview.length > 200 ? `${it.preview.slice(0, 200)}…` : it.preview;
  const disc = it.discrimination === null ? '' : `, 변별도 ${it.discrimination.toFixed(2)}`;
  return `「${preview}」 문항과 비슷한 유형으로 만들어줘 (정답률 ${Math.round(it.avgRate * 100)}%${disc})`;
}

/** 행 끝 "세션에서 만들기" — 에이전트를 고르는 작은 팝오버 */
function MakeInSession({ item }: { item: InsightItem }) {
  const navigate = useNavigate();
  const { data: agents = [] } = useAgents();
  const [open, setOpen] = useState(false);
  const [agentId, setAgentId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const last = readLocal(LAST_AGENT_KEY);
    setAgentId((cur) => cur || (agents.some((a) => a.id === last) ? last! : agents[0]?.id ?? ''));
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open, agents]);
  const create = useMutation({
    mutationFn: () => api.createSession(agentId, { title: `${item.materialTitle} ${item.itemNo ?? ''}번 유형` }),
    onSuccess: (s) => {
      writeLocal(LAST_AGENT_KEY, agentId);
      navigate(`/sessions/${s.id}`, { state: { prefill: prefillFor(item) } });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <div ref={ref} className="relative inline-block" onClick={(e) => e.stopPropagation()}>
      <Button size="xs" variant="text" onClick={() => setOpen((v) => !v)}>
        세션에서 만들기
      </Button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-72 bg-white border border-slate-200 rounded-lg shadow-lg p-2.5 space-y-2 text-left">
          <div className="text-[11px] text-slate-500">어느 에이전트의 세션에서 만들까요?</div>
          <select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="에이전트" className={`${inputClass} w-full text-xs`}>
            {agents.length === 0 && <option value="">에이전트 없음</option>}
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {agentTitle(a.seq, a.name)}
              </option>
            ))}
          </select>
          <ErrorBanner message={error} />
          <div className="flex justify-end gap-1.5">
            <Button size="xs" onClick={() => setOpen(false)}>
              취소
            </Button>
            <Button size="xs" variant="primary" disabled={!agentId || create.isPending} onClick={() => create.mutate()}>
              {create.isPending ? '여는 중…' : '세션 열기'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InsightsPage() {
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [yearFrom, setYearFrom] = useState<number | null>(null);
  const [yearTo, setYearTo] = useState<number | null>(null);
  const [band, setBand] = useState<Band>('all');
  const [examId, setExamId] = useState('');
  const { data: categories = [] } = useCategories();

  // 카테고리를 고르면 그 라벨 집합을 라벨 필터로 쓴다
  const effectiveLabelIds = useMemo(() => {
    if (labelIds.length) return labelIds;
    return categories.find((c) => c.id === categoryId)?.labelIds ?? [];
  }, [labelIds, categoryId, categories]);

  const labelsQ = useQuery({
    queryKey: ['insights', 'labels', { labelIds, categoryId, yearFrom, yearTo }],
    queryFn: () => api.insightLabels({ labelIds, categoryId: categoryId || undefined, yearFrom, yearTo }),
  });
  const range = BAND_RANGE[band];
  const itemsQ = useQuery({
    queryKey: ['insights', 'items', { effectiveLabelIds, band }],
    queryFn: () => api.insightItems({ labelIds: effectiveLabelIds, rateMin: range.rateMin, rateMax: range.rateMax, sort: 'rate', limit: 100 }),
  });
  const examsQ = useQuery({
    queryKey: ['insights', 'exams', { effectiveLabelIds }],
    queryFn: () => api.insightExams(effectiveLabelIds),
  });
  const exams = examsQ.data ?? [];
  useEffect(() => {
    if (exams.length && !exams.some((e) => e.material.id === examId)) setExamId(exams[0].material.id);
  }, [exams]);
  const examQ = useQuery({ queryKey: ['insights', 'exam', examId], queryFn: () => api.insightExam(examId), enabled: !!examId });
  const rates = labelsQ.data ?? [];
  const maxRate = Math.max(0.0001, ...rates.map((r) => r.avgRate));
  const items = itemsQ.data ?? [];
  const stat = examQ.data?.stat ?? null;

  return (
    <Page wide>
      <PageHeader title="데이터 탐색" sub="AI가 근거로 쓰는 성적 통계를 라벨·정답률 축으로 직접 봅니다 (성적 세트가 있는 시험 자료 기준)" />
      <Card className="p-3 space-y-2">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="w-72">
            <LabelPicker value={labelIds} onChange={setLabelIds} placeholder="라벨 (선택 안 하면 전체)" />
          </div>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass} aria-label="카테고리">
            <option value="">모든 카테고리</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={yearFrom ?? ''}
            onChange={(e) => setYearFrom(intOrNull(e.target.value))}
            placeholder="연도 from"
            aria-label="연도 시작"
            className={`${inputClass} w-28`}
          />
          <span className="text-slate-400">–</span>
          <input
            type="number"
            value={yearTo ?? ''}
            onChange={(e) => setYearTo(intOrNull(e.target.value))}
            placeholder="연도 to"
            aria-label="연도 끝"
            className={`${inputClass} w-28`}
          />
          <Segmented<Band>
            label="정답률 구간"
            value={band}
            onChange={setBand}
            options={[
              { value: 'all', label: '전체' },
              { value: 'low', label: '30% 미만' },
              { value: 'mid', label: '30~50%' },
              { value: 'high', label: '50% 이상' },
            ]}
          />
        </div>
        <div className="text-[11px] text-slate-400">변별도 = 상위 27% 정답률 − 하위 27% 정답률 · 응답 30 미만은 표본 적음</div>
      </Card>

      <div className="grid xl:grid-cols-2 gap-4 items-start">
        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="font-semibold text-slate-700">라벨별 평균 정답률</div>
            <span className="text-xs text-slate-400">막대를 누르면 그 라벨로 좁힙니다</span>
          </div>
          <ErrorBanner message={labelsQ.error ? errorMessage(labelsQ.error) : null} onRetry={() => labelsQ.refetch()} />
          {labelsQ.isLoading ? (
            <Loading />
          ) : rates.length === 0 ? (
            <Empty>성적이 있는 라벨이 없습니다.</Empty>
          ) : (
            <div className="space-y-1.5" role="img" aria-label="라벨별 평균 정답률">
              {[...rates]
                .sort((a, b) => b.avgRate - a.avgRate)
                .map((r) => {
                  const on = labelIds.includes(r.label.id);
                  return (
                    <button
                      key={r.label.id}
                      type="button"
                      onClick={() => setLabelIds(on ? labelIds.filter((x) => x !== r.label.id) : [r.label.id])}
                      className="w-full flex items-center gap-2 text-xs group"
                      title={`문항 ${r.itemCount} · 응답 ${num(r.n)}${r.p25 !== null && r.p75 !== null ? ` · p25 ${pct(r.p25)} · p75 ${pct(r.p75)}` : ''}`}
                    >
                      <span className={clsx('w-[120px] shrink-0 text-right truncate', on ? 'text-indigo-700 font-semibold' : 'text-slate-600')}>
                        {r.label.group} · {r.label.name}
                      </span>
                      <span className="flex-1 h-3 bg-slate-100 rounded overflow-hidden">
                        <span
                          className={clsx('block h-full rounded', on ? 'bg-indigo-600' : 'bg-[var(--series-1)] group-hover:opacity-80')}
                          style={{ width: `${(r.avgRate / maxRate) * 100}%` }}
                        />
                      </span>
                      <span className="w-12 text-right tabular-nums text-slate-700">{pct(r.avgRate)}</span>
                      <span className="w-14 text-right tabular-nums text-slate-400">n={num(r.n)}</span>
                    </button>
                  );
                })}
            </div>
          )}
        </Card>

        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="font-semibold text-slate-700">시험별 총점 분포</div>
            <select value={examId} onChange={(e) => setExamId(e.target.value)} className={`${inputClass} text-xs ml-auto max-w-[320px]`} aria-label="시험">
              {exams.length === 0 && <option value="">성적 있는 시험 없음</option>}
              {exams.map((e) => (
                <option key={e.material.id} value={e.material.id}>
                  {e.material.title} · n={num(e.n)}
                </option>
              ))}
            </select>
          </div>
          <ErrorBanner message={examQ.error ? errorMessage(examQ.error) : null} onRetry={() => examQ.refetch()} />
          {examQ.isLoading ? (
            <Loading />
          ) : !stat || stat.n === 0 ? (
            <Empty>아직 성적이 없습니다.</Empty>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <Stat label="평균" value={`${num(stat.mean, 1)} / ${num(stat.maxTotal, 1)}`} sub={`득점률 ${pct(stat.meanRate)} · n=${num(stat.n)}`} />
                <Stat label="표준편차" value={stat.std === null ? '–' : num(stat.std, 2)} />
                <Stat label="하위 10%" value={num(stat.p10, 1)} />
                <Stat label="1사분위" value={num(stat.p25, 1)} />
                <Stat label="중앙값" value={num(stat.p50, 1)} />
                <Stat label="3사분위" value={num(stat.p75, 1)} />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">총점 분포 (득점률 %)</div>
                <Histogram bins={stat.histogram} label="총점 분포" />
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card className="overflow-x-auto">
        <div className="px-4 pt-3 pb-2 flex items-center gap-2">
          <div className="font-semibold text-slate-700">문항</div>
          <span className="text-xs text-slate-400">{items.length}개 · 정답률 낮은 순</span>
        </div>
        <ErrorBanner message={itemsQ.error ? errorMessage(itemsQ.error) : null} onRetry={() => itemsQ.refetch()} />
        {itemsQ.isLoading ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty>조건에 맞는 문항이 없습니다.</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="text-left px-3 py-2 font-medium">시험</th>
                <th className="text-left px-3 py-2 font-medium w-14">번호</th>
                <th className="text-left px-3 py-2 font-medium">유형</th>
                <th className="text-right px-3 py-2 font-medium">배점</th>
                <th className="text-right px-3 py-2 font-medium">정답률</th>
                <th className="text-right px-3 py-2 font-medium">만점률</th>
                <th className="text-right px-3 py-2 font-medium" title="상위 27% − 하위 27% 정답률">
                  변별도
                </th>
                <th className="text-right px-3 py-2 font-medium">응답</th>
                <th className="text-left px-3 py-2 font-medium">문항</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.chunkId} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-2 text-slate-700 max-w-[200px] truncate" title={it.materialTitle}>
                    {it.materialTitle}
                  </td>
                  <td className="px-3 py-2 font-semibold">{it.itemNo ?? '–'}</td>
                  <td className="px-3 py-2 text-xs text-slate-500 whitespace-nowrap">
                    {it.questionType ? QUESTION_TYPE_LABEL[it.questionType as QuestionType] ?? it.questionType : '–'}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(it.maxScore, 1)}</td>
                  <td className="px-3 py-2 text-right">
                    <Chip className={rateTone(it.avgRate)}>{pct(it.avgRate)}</Chip>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{pct(it.fullRate)}</td>
                  <td className={clsx('px-3 py-2 text-right tabular-nums font-semibold', discTone(it.discrimination))}>
                    {it.discrimination === null ? '–' : it.discrimination.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                    {num(it.n)}
                    {it.smallSample && <span className="ml-1 text-[10px] text-amber-600">적음</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600 max-w-[320px] truncate" title={it.preview}>
                    {it.preview}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <MakeInSession item={it} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </Page>
  );
}
