import { useLocation } from 'react-router-dom';

// 路由切换顶部进度条：纯 CSS 动画（key 变化即重播），无状态、无副作用
export function RouteProgress() {
  const location = useLocation();
  return (
    <div key={location.pathname} className="pointer-events-none z-[100] h-0.5 bg-transparent" style={{ position: 'fixed', top: 0, left: 0, right: 0 }}>
      <div
        className="h-full bg-primary"
        style={{ animation: 'route-progress 500ms ease-out forwards' }}
      />
    </div>
  );
}
