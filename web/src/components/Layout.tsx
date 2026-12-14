import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { clearSession, getUser } from '../api/auth';
import { api } from '../api/client';
import { usd } from '../lib/format';

type NavItem = { to: string; label: string; match: string[] };
type NavGroup = { label: string; items: NavItem[] };

/** 메뉴 — 활성 판정은 경로 접두어 (자료·시험 상세는 지식베이스, /studio 는 세션) */
const NAV: NavGroup[] = [
  {
    label: '제작',
    items: [
      { to: '/common', label: '공통', match: ['/common', '/rules', '/labels'] },
      { to: '/agents', label: '에이전트', match: ['/agents'] },
      { to: '/sessions', label: '세션', match: ['/sessions', '/studio'] },
      { to: '/documents', label: '결과물', match: ['/documents'] },
      { to: '/knowledge', label: '지식베이스', match: ['/knowledge', '/materials', '/exams'] },
    ],
  },
  {
    label: '분석',
    items: [
      { to: '/insights', label: '데이터 탐색', match: ['/insights'] },
      { to: '/memory', label: '학습 메모리', match: ['/memory'] },
    ],
  },
  {
    label: '관리',
    items: [{ to: '/settings', label: '설정', match: ['/settings'] }],
  },
];

function matches(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 대화가 끝나면 비용을 다시 읽는다 */
export function useRefreshUsage() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['usage'] });
}

export function Layout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = getUser();
  const { data: usage } = useQuery({ queryKey: ['usage'], queryFn: api.usage, refetchInterval: 5 * 60_000 });
  const ratio = usage && usage.monthBudgetUsd > 0 ? Math.min(1, usage.monthCostUsd / usage.monthBudgetUsd) : 0;

  const logout = () => {
    api.logout().catch(() => undefined);
    clearSession();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-full min-h-0">
      <aside className="no-print w-52 shrink-0 bg-slate-900 text-slate-300 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-800">
          <div className="text-white font-bold tracking-tight">EDU FACTORY</div>
          <div className="text-[11px] text-slate-500 mt-0.5">문제·교육자료 제작</div>
        </div>
        <nav className="p-3 text-sm">
          {NAV.map((g) => (
            <div key={g.label} className="space-y-1">
              <div className="text-[11px] text-slate-500 px-3 pt-3 pb-1">{g.label}</div>
              {g.items.map((n) => {
                const active = matches(pathname, n.match);
                return (
                  <Link
                    key={n.to}
                    to={n.to}
                    aria-current={active ? 'page' : undefined}
                    className={clsx('block px-3 py-2 rounded-lg transition', active ? 'bg-slate-800 text-white font-semibold' : 'hover:bg-slate-800/60')}
                  >
                    {n.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="mt-auto p-4 border-t border-slate-800 text-xs space-y-2">
          <div className="flex justify-between gap-2">
            <span>이번 달 AI 비용</span>
            <span className="text-white tabular-nums">
              {usage ? `${usd(usage.monthCostUsd)} / ${usd(usage.monthBudgetUsd, 0)}` : '–'}
            </span>
          </div>
          <div
            className="h-1.5 bg-slate-800 rounded-full overflow-hidden"
            role="meter"
            aria-label="이번 달 AI 비용"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
          >
            <div className={clsx('h-full', ratio >= 0.9 ? 'bg-red-400' : 'bg-indigo-400')} style={{ width: `${ratio * 100}%` }} />
          </div>
          <div className="pt-2 text-slate-500 flex justify-between gap-2">
            <span className="truncate" title={user?.email}>
              {user?.name ?? '사용자'}
            </span>
            <button type="button" onClick={logout} className="hover:text-white shrink-0">
              로그아웃
            </button>
          </div>
        </div>
      </aside>
      <main className="flex-1 min-w-0 min-h-0 flex flex-col">
        <Outlet />
      </main>
    </div>
  );
}

/** 일반 화면(세션 제외)의 스크롤 영역 */
export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className={clsx('px-6 py-5 space-y-4', wide ? 'max-w-[1600px]' : 'max-w-[1280px]')}>{children}</div>
    </div>
  );
}

/** 화면 안 하위 탭 (공통·지식베이스) — 밑줄 스타일 */
export function SubTabs({ tabs, current, onChange }: { tabs: { value: string; label: string }[]; current: string; onChange: (v: string) => void }) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-slate-200">
      {tabs.map((t) => {
        const on = t.value === current;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={clsx(
              'px-3 py-2 text-sm font-medium -mb-px border-b-2 transition',
              on ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
