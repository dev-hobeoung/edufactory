import { Page } from '../../components/Layout';
import { Card, PageHeader } from '../../components/ui';

export default function MemoryPage() {
  return (
    <Page>
      <PageHeader title="학습 메모리" sub="결과물 평가가 쌓이면 에이전트가 무엇을 잘하고 무엇을 자주 고치는지 여기서 봅니다." />
      <Card className="p-10 text-center space-y-1">
        <div className="text-sm font-semibold text-slate-600">준비 중</div>
        <div className="text-sm text-slate-400">결과물 평가가 쌓이면 여기서 인사이트를 봅니다</div>
      </Card>
    </Page>
  );
}
