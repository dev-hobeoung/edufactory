import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Page, SubTabs } from '../../components/Layout';
import { PageHeader } from '../../components/ui';
import { LabelsContent } from '../LabelsPage';
import { RulesContent } from '../rules/RulesPage';
import { CategoriesTab } from './CategoriesTab';
import { ContextsTab } from './ContextsTab';

type Tab = 'contexts' | 'categories' | 'rules' | 'labels';

const TABS: { value: Tab; label: string }[] = [
  { value: 'contexts', label: '컨텍스트' },
  { value: 'categories', label: '카테고리' },
  { value: 'rules', label: '규칙' },
  { value: 'labels', label: '라벨' },
];

function tabOf(pathname: string): Tab {
  if (pathname.startsWith('/common/categories')) return 'categories';
  if (pathname.startsWith('/common/rules')) return 'rules';
  if (pathname.startsWith('/common/labels')) return 'labels';
  return 'contexts';
}

export default function CommonPage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { contextId } = useParams<{ contextId: string }>();
  const tab = tabOf(pathname);
  return (
    <Page wide>
      <PageHeader title="공통" sub="모든 에이전트가 공유하는 것 — 컨텍스트 계층 · 카테고리 · 규칙(조건부 주입) · 라벨" />
      <SubTabs tabs={TABS} current={tab} onChange={(v) => navigate(`/common/${v}`)} />
      {tab === 'contexts' && <ContextsTab contextId={contextId} />}
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'rules' && <RulesContent />}
      {tab === 'labels' && <LabelsContent />}
    </Page>
  );
}
