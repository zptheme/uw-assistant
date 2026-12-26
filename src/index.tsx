/* eslint-disable react-refresh/only-export-components -- 应用入口文件，无导出属正常 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { ErrorFallback } from '@/components/ErrorFallback';
import { initDatabase } from '@/db/database';
import { bootMark } from '@/lib/bootPerf';
import { installPersistHooks } from '@/lib/persistHooks';
import { installOverlayBackBridge } from '@/lib/overlayStack';
import App from './app';
import './index.css';

// ⚠️ 本地数据库初始化不依赖 React：入口就启动，与首屏渲染重叠（幂等，内部有 in-flight 去重）。
bootMark('entry');
void initDatabase().catch((e) => {
  console.error('[db] 入口预启动失败，交由应用初始化重试：', e);
});

// 关窗 / 刷新 / 切后台的落盘兜底：pagehide / visibilitychange / Tauri onCloseRequested 全接上
installPersistHooks();
// Android 返回键 / 侧滑返回统一桥：先关闭最上层弹窗，再由原生处理页面后退
installOverlayBackBridge();

const landingRoute = (() => {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash) return hash; // 桌面端 HashRouter
  const base = import.meta.env.MIAODA_CLIENT_BASE_PATH || '/';
  return `/${window.location.pathname.slice(base === '/' ? 1 : base.length)}`; // 网页端 BrowserRouter
})();
if (landingRoute === '/') {
  void import('@/pages/DashboardPage/DashboardPage');
}

// 移动端：输入框聚焦时自动滚动到可见区域（避免被虚拟键盘挡住）
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      setTimeout(() => active.scrollIntoView({ behavior: 'auto', block: 'nearest' }), 100);
    }
  });
}

// Tauri 桌面端用 HashRouter（file:// 协议下 BrowserRouter 拿不到路由），网页端用 BrowserRouter
const Router = import.meta.env.TAURI_ENV_PLATFORM ? HashRouter : BrowserRouter;

const host = document.getElementById('root')!;
createRoot(host).render(
  <StrictMode>
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <Router>
        <App />
      </Router>
    </ErrorBoundary>
  </StrictMode>,
);
