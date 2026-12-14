import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { ChunkInput, ChunkType, DifficultyLevel, DifficultyMode, MaterialDetail, MaterialKind, MaterialOrigin } from '../../api/types';
import { DifficultyChip, OriginChip } from '../../components/knowledge';
import { LabelList } from '../../components/LabelBadge';
import { Page } from '../../components/Layout';
import { LabelPicker } from '../../components/pickers';
import { Button, Card, Chip, ConfirmButton, Empty, ErrorBanner, Field, Loading, Segmented, Toggle, inputClass } from '../../components/ui';
import { bytes, dateTime } from '../../lib/format';
import {
  CHUNK_TYPES,
  CHUNK_TYPE_LABEL,
  DIFFICULTY_LEVELS,
  DIFFICULTY_LEVEL_LABELS,
  MATERIAL_KINDS,
  MATERIAL_KIND_LABEL,
  ORIGINS,
  ORIGIN_LABELS,
  PROCESSING_STATUSES,
} from '../../lib/labels';
import { useToast } from '../../lib/toast';
import { ChunkCard } from './ChunkCard';
import { ChunkEditor, chunkToInput, emptyChunkInput } from './ChunkEditor';
import { StatusBadge } from './MaterialsPage';

function MetaEditor({ m, onSaved }: { m: MaterialDetail; onSaved: () => void }) {
  const toast = useToast();
  const initialMode: DifficultyMode = m.difficulty?.basis === 'MANUAL' ? 'MANUAL' : 'AUTO';
  const [title, setTitle] = useState(m.title);
  const [kind, setKind] = useState<MaterialKind>(m.kind);
  const [description, setDescription] = useState(m.description ?? '');
  const [labelIds, setLabelIds] = useState(m.labels.map((l) => l.id));
  const [isExam, setIsExam] = useState(m.isExam);
  const [origin, setOrigin] = useState<MaterialOrigin | ''>(m.origin ?? '');
  const [examYear, setExamYear] = useState(m.examYear !== null ? String(m.examYear) : '');
  const [difficultyMode, setDifficultyMode] = useState<DifficultyMode>(initialMode);
  const [difficultyManual, setDifficultyManual] = useState<DifficultyLevel>(m.difficulty?.level ?? 'MEDIUM');
  const [excluded, setExcluded] = useState(m.excludedFromRetrieval);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(m.title);
    setKind(m.kind);
    setDescription(m.description ?? '');
    setLabelIds(m.labels.map((l) => l.id));
    setIsExam(m.isExam);
    setOrigin(m.origin ?? '');
    setExamYear(m.examYear !== null ? String(m.examYear) : '');
    setDifficultyMode(m.difficulty?.basis === 'MANUAL' ? 'MANUAL' : 'AUTO');
    setDifficultyManual(m.difficulty?.level ?? 'MEDIUM');
    setExcluded(m.excludedFromRetrieval);
  }, [m.id, m.updatedAt]);

  const yearNum = Number.parseInt(examYear, 10);
  const yearValue = Number.isFinite(yearNum) ? yearNum : null;
  const dirty =
    title !== m.title ||
    kind !== m.kind ||
    description !== (m.description ?? '') ||
    isExam !== m.isExam ||
    (origin || null) !== m.origin ||
    yearValue !== m.examYear ||
    difficultyMode !== initialMode ||
    (difficultyMode === 'MANUAL' && difficultyManual !== m.difficulty?.level) ||
    excluded !== m.excludedFromRetrieval ||
    JSON.stringify([...labelIds].sort()) !== JSON.stringify(m.labels.map((l) => l.id).sort());

  const save = useMutation({
    mutationFn: () =>
      api.updateMaterial(m.id, {
        title: title.trim(),
        kind,
        description: description.trim() || null,
        labelIds,
        isExam,
        origin: origin || null,
        examYear: yearValue,
        difficultyMode,
        difficultyManual: difficultyMode === 'MANUAL' ? difficultyManual : null,
        excludedFromRetrieval: excluded,
      }),
    onSuccess: () => {
      toast('저장했습니다');
      setError(null);
      onSaved();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <Card className="p-4 space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <Field label="제목">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} w-full`} />
        </Field>
        <Field label="종류">
          <select value={kind} onChange={(e) => setKind(e.target.value as MaterialKind)} className={`${inputClass} w-full`}>
            {MATERIAL_KINDS.map((k) => (
              <option key={k} value={k}>
                {MATERIAL_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="설명">
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={`${inputClass} w-full`} />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-3 items-end">
        <div className="col-span-2 space-y-1">
          <span className="text-xs font-medium text-slate-500">자료 라벨 (바꾸면 모든 청크를 다시 임베딩합니다)</span>
          <LabelPicker value={labelIds} onChange={setLabelIds} />
        </div>
        <div className="flex items-center gap-2 pb-1.5">
          <Toggle checked={isExam} onChange={setIsExam} label="시험 자료" />
          <span className="text-sm text-slate-700">시험 자료 (성적 입력)</span>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-3 items-end">
        <Field label="출처" hint="에이전트 검색 범위·가중치">
          <select value={origin} onChange={(e) => setOrigin(e.target.value as MaterialOrigin | '')} className={`${inputClass} w-full`}>
            <option value="">지정 안 함</option>
            {ORIGINS.map((o) => (
              <option key={o} value={o}>
                {ORIGIN_LABELS[o]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="연도">
          <input type="number" value={examYear} onChange={(e) => setExamYear(e.target.value)} placeholder="예: 2025" className={`${inputClass} w-full`} />
        </Field>
        <div className="space-y-1">
          <span className="text-xs font-medium text-slate-500">난이도</span>
          <div className="flex items-center gap-2">
            <Segmented<DifficultyMode>
              label="난이도 모드"
              value={difficultyMode}
              onChange={setDifficultyMode}
              options={[
                { value: 'AUTO', label: '자동 추정' },
                { value: 'MANUAL', label: '직접 지정' },
              ]}
            />
            {difficultyMode === 'MANUAL' && (
              <select
                value={difficultyManual}
                onChange={(e) => setDifficultyManual(e.target.value as DifficultyLevel)}
                aria-label="난이도 단계"
                className={`${inputClass} text-xs`}
              >
                {DIFFICULTY_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {DIFFICULTY_LEVEL_LABELS[l]}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 pb-1.5">
          <Toggle checked={excluded} onChange={setExcluded} label="검색에서 제외" />
          <div className="text-sm">
            <div className="text-slate-700">검색에서 제외</div>
            <div className="text-[11px] text-slate-400">에이전트 근거 검색에 쓰지 않습니다</div>
          </div>
        </div>
      </div>
      <ErrorBanner message={error} />
      <div className="flex justify-end">
        <Button variant="primary" disabled={!dirty || !title.trim() || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? '저장 중…' : '정보 저장'}
        </Button>
      </div>
    </Card>
  );
}

export default function MaterialDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [typeFilter, setTypeFilter] = useState<ChunkType | ''>('');
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['material', id],
    queryFn: () => api.material(id),
    refetchInterval: (q) => (q.state.data && PROCESSING_STATUSES.includes(q.state.data.status) ? 2500 : false),
  });
  const m = query.data;
  const processing = !!m && PROCESSING_STATUSES.includes(m.status);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['material', id] });
    qc.invalidateQueries({ queryKey: ['materials'] });
    qc.invalidateQueries({ queryKey: ['knowledge-stats'] });
  };

  const process = useMutation({
    mutationFn: (restructure: boolean) => api.processMaterial(id, restructure),
    onSuccess: (_, restructure) => {
      toast(restructure ? '구조화를 다시 시작했습니다' : '임베딩을 다시 시작했습니다');
      invalidate();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteMaterial(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['knowledge-stats'] });
      navigate('/knowledge/materials');
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const saveChunk = useMutation({
    mutationFn: ({ chunkId, input }: { chunkId: string | 'new'; input: ChunkInput }) =>
      chunkId === 'new' ? api.addChunk(id, input) : api.updateChunk(chunkId, input),
    onSuccess: () => {
      setEditing(null);
      toast('청크를 저장했습니다');
      invalidate();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const deleteChunk = useMutation({
    mutationFn: (chunkId: string) => api.deleteChunk(chunkId),
    onSuccess: invalidate,
    onError: (e) => setError(errorMessage(e)),
  });

  const chunks = useMemo(() => (m?.chunks ?? []).filter((c) => !typeFilter || c.chunkType === typeFilter), [m, typeFilter]);
  const typeCounts = useMemo(() => {
    const map = new Map<ChunkType, number>();
    for (const c of m?.chunks ?? []) map.set(c.chunkType, (map.get(c.chunkType) ?? 0) + 1);
    return map;
  }, [m]);

  if (query.isLoading) return <Loading />;
  if (!m)
    return (
      <Page>
        <ErrorBanner message={query.error ? errorMessage(query.error) : '자료를 찾을 수 없습니다'} onRetry={() => query.refetch()} />
      </Page>
    );

  return (
    <Page wide>
      <div className="flex items-start gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          <Link to="/knowledge/materials" className="text-xs text-slate-400 hover:text-slate-600">
            ← 지식베이스 · 자료
          </Link>
          <h1 className="text-2xl font-bold text-slate-800 mt-0.5">{m.title}</h1>
          <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-slate-500">
            <StatusBadge status={m.status} message={m.error ?? m.statusMessage} />
            <span>{MATERIAL_KIND_LABEL[m.kind]}</span>
            {m.isExam && <Chip className="bg-indigo-50 text-indigo-700">시험</Chip>}
            {m.origin && <OriginChip origin={m.origin} />}
            {m.examYear !== null && <span>{m.examYear}년</span>}
            {m.difficulty && <DifficultyChip difficulty={m.difficulty} />}
            {m.excludedFromRetrieval && <Chip className="bg-slate-100 text-slate-500">검색 제외</Chip>}
            <span>
              {m.sourceType}
              {m.fileName ? ` · ${m.fileName} (${bytes(m.fileSize)})` : ''}
            </span>
            <span>
              청크 {m.chunkCount} · 임베딩 {m.embeddedCount}
            </span>
            <span className="tabular-nums">적용 {m.retrievalUseCount ?? 0}회 · 인용 {m.retrievalCiteCount ?? 0}회</span>
            {m.structuredBy && <span>{m.structuredBy === 'AI' ? 'AI 구조화' : '규칙 분할'}</span>}
            <span>수정 {dateTime(m.updatedAt)}</span>
            <LabelList labels={m.labels} />
          </div>
          {m.statusMessage && processing && <div className="text-xs text-indigo-600 mt-1">{m.statusMessage}</div>}
          {m.status === 'FAILED' && m.error && (
            <div className="mt-2 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{m.error}</div>
          )}
        </div>
        <div className="flex gap-2 flex-wrap">
          {m.isExam && (
            <Link to={`/exams/${m.id}`}>
              <Button>시험·성적</Button>
            </Link>
          )}
          {m.fileName && <Button onClick={() => api.downloadMaterialFile(m.id, m.fileName ?? 'file').catch((e) => setError(errorMessage(e)))}>원본</Button>}
          <Button disabled={processing || process.isPending} onClick={() => process.mutate(false)}>
            임베딩 다시
          </Button>
          <Button
            disabled={processing || process.isPending || m.scoreSetCount > 0}
            title={m.scoreSetCount > 0 ? '성적 세트가 있어 다시 구조화할 수 없습니다' : '추출·구조화부터 다시 합니다 (청크 편집 내용이 사라집니다)'}
            onClick={() => process.mutate(true)}
          >
            구조화 다시
          </Button>
          <ConfirmButton label="자료 삭제" variant="secondary" size="sm" confirmLabel="청크·성적까지 삭제" onConfirm={() => remove.mutate()} />
        </div>
      </div>

      <ErrorBanner message={error} />
      <MetaEditor m={m} onSaved={invalidate} />

      <div className="flex items-center gap-2 flex-wrap">
        <div className="font-semibold text-slate-700">청크</div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ChunkType | '')}
          aria-label="청크 종류 필터"
          className={`${inputClass} text-xs py-1`}
        >
          <option value="">전체 ({m.chunks.length})</option>
          {CHUNK_TYPES.filter((t) => typeCounts.has(t)).map((t) => (
            <option key={t} value={t}>
              {CHUNK_TYPE_LABEL[t]} ({typeCounts.get(t)})
            </option>
          ))}
        </select>
        <div className="ml-auto">
          <Button variant="primary" disabled={processing || editing === 'new'} onClick={() => setEditing('new')}>
            + 청크 추가
          </Button>
        </div>
      </div>

      {processing && m.chunks.length === 0 && <Loading label="자료를 처리하고 있습니다…" />}
      {!processing && m.chunks.length === 0 && editing !== 'new' && <Empty>청크가 없습니다.</Empty>}

      <div className="space-y-2">
        {chunks.map((c) =>
          editing === c.id ? (
            <ChunkEditor
              key={c.id}
              initial={chunkToInput(c)}
              aiLabelIds={c.labels.filter((l) => l.source === 'AI').map((l) => l.id)}
              saving={saveChunk.isPending}
              onCancel={() => setEditing(null)}
              onSave={(input) => saveChunk.mutate({ chunkId: c.id, input })}
            />
          ) : (
            <ChunkCard
              key={c.id}
              chunk={c}
              onEdit={() => setEditing(c.id)}
              onDelete={() => deleteChunk.mutate(c.id)}
              deleting={deleteChunk.isPending}
            />
          ),
        )}
        {editing === 'new' && (
          <ChunkEditor
            initial={emptyChunkInput(m.isExam)}
            saving={saveChunk.isPending}
            onCancel={() => setEditing(null)}
            onSave={(input) => saveChunk.mutate({ chunkId: 'new', input })}
          />
        )}
      </div>
    </Page>
  );
}
