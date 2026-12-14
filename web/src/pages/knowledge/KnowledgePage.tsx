import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import { Page, SubTabs } from '../../components/Layout';
import { Button, ErrorBanner, PageHeader, Stat } from '../../components/ui';
import { num, pct } from '../../lib/format';
import { MATERIAL_KIND_LABEL } from '../../lib/labels';
import type { MaterialKind } from '../../api/types';
import { ExamsContent } from '../exams/ExamsPage';
import { MaterialsContent } from '../materials/MaterialsPage';
import { SearchPanel } from '../materials/SearchPanel';
import { UploadModal } from '../materials/UploadModal';

type Tab = 'materials' | 'exams' | 'search';

const TABS: { value: Tab; label: string }[] = [
  { value: 'materials', label: '자료' },
  { value: 'exams', label: '시험·성적' },
  { value: 'search', label: '검색 테스트' },
];

function tabOf(pathname: string): Tab {
  if (pathname.startsWith('/knowledge/exams')) return 'exams';
  if (pathname.startsWith('/knowledge/search')) return 'search';
  return 'materials';
}

function KnowledgeStatsTiles() {
  const query = useQuery({ queryKey: ['knowledge-stats'], queryFn: api.knowledgeStats, staleTime: 30_000 });
  const s = query.data;
  if (query.error) return <ErrorBanner message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  if (!s) return null;
  const cov = s.difficultyCoverage ?? { measured: 0, proxy: 0, manual: 0, none: 0 };
  const covTotal = cov.measured + cov.proxy + cov.manual + cov.none;
  const covRate = covTotal ? (cov.measured + cov.proxy + cov.manual) / covTotal : null;
  const byKind = Object.entries(s.materials?.byKind ?? {})
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${MATERIAL_KIND_LABEL[k as MaterialKind] ?? k} ${n}`)
    .join(' · ');
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
      <Stat label="자료" value={num(s.materials?.total ?? 0)} sub={byKind || undefined} />
      <Stat label="청크 · 임베딩" value={`${num(s.chunks)} · ${num(s.embedded)}`} sub={s.chunks ? `임베딩 ${pct(s.embedded / s.chunks)}` : undefined} />
      <Stat label="성적 있는 문항" value={num(s.scoredItems)} sub={`성적 세트 ${num(s.scoreSets)} · 응답 ${num(s.respondents)}`} />
      <Stat
        label="난이도 속성 보유"
        value={covRate === null ? '–' : pct(covRate)}
        sub={`실측 ${num(cov.measured)} · 추정 ${num(cov.proxy)} · 수동 ${num(cov.manual)}`}
      />
      <Stat
        label="출처 속성 보유"
        value={`${num(s.originCoverage?.withOrigin ?? 0)} / ${num(s.originCoverage?.total ?? 0)}`}
        sub={s.originCoverage?.total ? pct((s.originCoverage.withOrigin ?? 0) / s.originCoverage.total) : undefined}
      />
      <Stat label="이번 주 적용 · 인용률" value={`${num(s.weekApplied)} · ${pct(s.weekCiteRate)}`} sub="에이전트 요청에 근거로 들어간 횟수" />
    </div>
  );
}

export default function KnowledgePage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [uploadOpen, setUploadOpen] = useState(false);
  const tab = tabOf(pathname);
  return (
    <Page wide>
      <PageHeader
        title="지식베이스"
        sub="자료를 구조화·임베딩해 쌓고, 시험 성적을 붙여 출처·난이도 속성을 만듭니다. 에이전트는 이 중 자기 범위만 검색합니다"
        actions={
          <>
            <Button onClick={() => navigate('/knowledge/search')}>검색 테스트</Button>
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              + 자료 올리기
            </Button>
          </>
        }
      />
      <SubTabs tabs={TABS} current={tab} onChange={(v) => navigate(`/knowledge/${v}`)} />
      {tab === 'materials' && (
        <>
          <KnowledgeStatsTiles />
          <MaterialsContent />
        </>
      )}
      {tab === 'exams' && <ExamsContent />}
      {tab === 'search' && <SearchPanel title={null} />}
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(m) => {
          setUploadOpen(false);
          qc.invalidateQueries({ queryKey: ['materials'] });
          qc.invalidateQueries({ queryKey: ['knowledge-stats'] });
          navigate(`/materials/${m.id}`);
        }}
      />
    </Page>
  );
}
