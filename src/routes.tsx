// 路由表（RouteObject 形式）：交给 Layout 用 useRoutes(routes, location) 逐层渲染，
// 这样转场时「上一层」能保持原内容（用 <Routes> + <Outlet> 时退场层会被新路由内容覆盖）。
// 全部页面懒加载，应用打开即用（无启动锁）。
import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, type RouteObject } from 'react-router-dom';

const Loading = () => (
  <div className="flex h-40 items-center justify-center">
    <div className="size-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
  </div>
);

const DashboardPage = lazy(() => import('@/pages/DashboardPage/DashboardPage'));
const CaseListPage = lazy(() => import('@/pages/CaseListPage/CaseListPage'));
const CaseFormPage = lazy(() => import('@/pages/CaseFormPage/CaseFormPage'));
const CaseDetailPage = lazy(() => import('@/pages/CaseDetailPage/CaseDetailPage'));
const HistoryPage = lazy(() => import('@/pages/HistoryPage/HistoryPage'));
const KnowledgePage = lazy(() => import('@/pages/KnowledgePage/KnowledgePage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage/SettingsPage'));
const GuidePage = lazy(() => import('@/pages/GuidePage/GuidePage'));
const AiChatPage = lazy(() => import('@/pages/AiChatPage/AiChatPage'));
const OfficialSitePage = lazy(() => import('@/pages/OfficialSitePage/OfficialSitePage'));

const page = (node: ReactNode) => <Suspense fallback={<Loading />}>{node}</Suspense>;

export const PAGES: RouteObject[] = [
  { path: '/', element: page(<DashboardPage />) },
  { path: '/cases', element: page(<CaseListPage />) },
  { path: '/cases/new', element: page(<CaseFormPage />) },
  { path: '/cases/:id', element: page(<CaseDetailPage />) },
  { path: '/cases/:id/edit', element: page(<CaseFormPage />) },
  { path: '/history', element: page(<HistoryPage />) },
  { path: '/knowledge', element: page(<KnowledgePage />) },
  { path: '/settings', element: page(<SettingsPage />) },
  { path: '/guide', element: page(<GuidePage />) },
  { path: '/ai-chat', element: page(<AiChatPage />) },
  { path: '/official', element: page(<OfficialSitePage />) },
  { path: '*', element: <Navigate to="/" replace /> },
];

export default PAGES;
