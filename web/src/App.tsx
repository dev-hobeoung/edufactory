import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { isLoggedIn } from './api/auth';
import { Layout } from './components/Layout';
import AgentDetailPage from './pages/agents/AgentDetailPage';
import AgentsPage from './pages/agents/AgentsPage';
import CommonPage from './pages/common/CommonPage';
import DocumentDetailPage from './pages/documents/DocumentDetailPage';
import DocumentsPage from './pages/documents/DocumentsPage';
import ExamDetailPage from './pages/exams/ExamDetailPage';
import InsightsPage from './pages/insights/InsightsPage';
import KnowledgePage from './pages/knowledge/KnowledgePage';
import LoginPage from './pages/LoginPage';
import MaterialDetailPage from './pages/materials/MaterialDetailPage';
import MemoryPage from './pages/memory/MemoryPage';
import PrintDocumentPage from './pages/PrintDocumentPage';
import SettingsPage from './pages/SettingsPage';
import StudioPage from './pages/studio/StudioPage';

function RequireLogin({ children }: { children: ReactNode }) {
  const location = useLocation();
  if (!isLoggedIn()) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <>{children}</>;
}

/** 옛 주소 /studio/:id → /sessions/:id (id 유지) */
function StudioRedirect() {
  const { conversationId } = useParams<{ conversationId: string }>();
  return <Navigate to={conversationId ? `/sessions/${conversationId}` : '/sessions'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/print/documents/:id"
        element={
          <RequireLogin>
            <PrintDocumentPage />
          </RequireLogin>
        }
      />
      <Route
        element={
          <RequireLogin>
            <Layout />
          </RequireLogin>
        }
      >
        {/* 제작 */}
        <Route path="/common" element={<Navigate to="/common/contexts" replace />} />
        <Route path="/common/contexts" element={<CommonPage />} />
        <Route path="/common/contexts/:contextId" element={<CommonPage />} />
        <Route path="/common/categories" element={<CommonPage />} />
        <Route path="/common/rules" element={<CommonPage />} />
        <Route path="/common/labels" element={<CommonPage />} />
        <Route path="/rules" element={<Navigate to="/common/rules" replace />} />
        <Route path="/labels" element={<Navigate to="/common/labels" replace />} />

        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/agents/:agentId" element={<AgentDetailPage />} />

        <Route path="/sessions" element={<StudioPage />} />
        <Route path="/sessions/:sessionId" element={<StudioPage />} />
        <Route path="/studio" element={<Navigate to="/sessions" replace />} />
        <Route path="/studio/:conversationId" element={<StudioRedirect />} />

        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/documents/:id" element={<DocumentDetailPage />} />

        <Route path="/knowledge" element={<Navigate to="/knowledge/materials" replace />} />
        <Route path="/knowledge/materials" element={<KnowledgePage />} />
        <Route path="/knowledge/exams" element={<KnowledgePage />} />
        <Route path="/knowledge/search" element={<KnowledgePage />} />
        <Route path="/materials" element={<Navigate to="/knowledge/materials" replace />} />
        <Route path="/materials/:id" element={<MaterialDetailPage />} />
        <Route path="/exams" element={<Navigate to="/knowledge/exams" replace />} />
        <Route path="/exams/:materialId" element={<ExamDetailPage />} />

        {/* 분석 */}
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/memory" element={<MemoryPage />} />

        {/* 관리 */}
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/sessions" replace />} />
    </Routes>
  );
}
