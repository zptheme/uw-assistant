// 主布局：移动端页面自带顶栏（AppBar/首页问候头）+ 4 Tab 毛玻璃底栏（中央凸起「问小保」）；
// lg 以上保留顶部通栏与左侧侧栏（桌面形态不倒退）。
// 页面滚动容器是 .page-layer（绝对定位 + 滚动），底部固定元素必须在页面层内用 sticky。
// EXPORTS: Layout
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useRoutes, type Location } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAppStore } from '@/stores/app-store';
import { MOBILE_NAV_ITEMS, NAV_ITEMS } from '@/lib/nav';
import { PersistBanner } from '@/components/layout/PersistBanner';
import { Toaster } from '@/components/ui/sonner';
import { APP_VERSION, BRAND_NAME, BRAND_TAGLINE, OFFICIAL_SITE } from '@/lib/brand';
import { PAGES } from '@/routes';
import { openExternal } from '@/lib/openExternal';
import { useThemeMode } from '@/lib/theme';
import { useVisualViewport } from '@/hooks/use-visual-viewport';
import { useHeroParallax } from '@/hooks/use-hero-parallax';
import { notifyDueFollowups, scheduleUpcomingFollowups } from '@/lib/notify';
import {
  applyFollowupAction, parseNativeNotificationPayload, parsePluginAction,
  type NotificationTapPayload,
} from '@/lib/notificationEvents';
import { isTauri } from '@/lib/platform';
import { bootMark, bootReport } from '@/lib/bootPerf';
import { useBootHint } from '@/lib/bootState';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { BrandMark } from '@/components/app';
import { IcSearch } from '@/components/icons';
import { CommandPalette, openCommandPalette } from '@/components/motion';
import { MobileOverlays, openNotifications } from '@/components/mobile/MobileOverlays';
import { NoticeBanner } from '@/components/mobile/NoticeBanner';
import { UpdateDialog } from '@/components/app';
import { useUpdateStore } from '@/stores/update-store';

type NavDir = 'forward' | 'back';

/** 页面滚动位置记忆：从详情返回列表 / 知识库结果时回到原位置，不跳顶 */
const scrollMemory = new Map<string, number>();

/** 单层页面：按「这一层自己的 location」解析路由，保证退场层内容不被新路由覆盖。 */
const PageLayer = ({ loc, dir, phase }: { loc: Location; dir: NavDir; phase: 'enter' | 'exit' }) => {
  const element = useRoutes(PAGES, loc);
  const fill = loc.pathname === '/ai-chat' || loc.pathname === '/knowledge';
  const layerRef = useRef<HTMLDivElement>(null);
  const scrollKey = `${loc.pathname}${loc.search}`;

  useEffect(() => {
    if (phase !== 'enter') return;
    const el = layerRef.current;
    if (!el) return;
    const saved = scrollMemory.get(scrollKey) ?? 0;
    if (saved > 0 && el.scrollHeight > saved) {
      // 等页面首帧渲染完再恢复，避免图片 / 异步内容尚未撑开时被截断
      requestAnimationFrame(() => { if (layerRef.current === el) el.scrollTop = saved; });
    }
    const onScroll = () => scrollMemory.set(scrollKey, el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollMemory.set(scrollKey, el.scrollTop);
      el.removeEventListener('scroll', onScroll);
    };
  }, [phase, scrollKey, loc.key]);

  return (
    <div ref={layerRef} className={`page-layer page-${phase}-${dir}`} aria-hidden={phase === 'exit'}>
      <div className={cn('mx-auto flex w-full max-w-[620px] flex-col lg:max-w-[1200px] lg:px-8 lg:py-6', fill ? 'h-full min-h-0' : 'min-h-full')}>
        {element}
        <footer className="mt-auto hidden px-6 pb-2 pt-6 text-center text-[0.8125rem] leading-relaxed text-ink-faint lg:block lg:px-0">
          © 2026 子佩工作室 · {BRAND_NAME} v{APP_VERSION} · 结论仅供沟通参考，正式核保以保险公司为准
        </footer>
      </div>
    </div>
  );
};

export const Layout = () => {
  const ready = useAppStore((s) => s.ready);
  const init = useAppStore((s) => s.init);
  const bootHint = useBootHint();
  const role = useAppStore((s) => s.role);
  const uiTextScale = useAppStore((s) => s.uiTextScale);
  const location = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);

  // 导航方向：自己维护 location.key 栈 —— 命中栈内旧键＝后退，否则＝前进。
  const navStack = useRef<string[]>([]);
  const dirRef = useRef<NavDir>('forward');
  if (navStack.current[navStack.current.length - 1] !== location.key) {
    const at = navStack.current.indexOf(location.key);
    if (at >= 0) {
      navStack.current.length = at + 1;
      dirRef.current = 'back';
    } else {
      navStack.current.push(location.key);
      dirRef.current = 'forward';
    }
  }
  const dir: NavDir = dirRef.current;

  const [layer, setLayer] = useState<{ cur: Location; prev: Location | null; dir: NavDir }>({
    cur: location,
    prev: null,
    dir: 'forward',
  });
  const exitTimer = useRef<number | null>(null);

  useEffect(() => {
    setLayer((s) => (s.cur.key === location.key ? s : { cur: location, prev: s.cur, dir }));
    if (exitTimer.current) window.clearTimeout(exitTimer.current);
    exitTimer.current = window.setTimeout(() => setLayer((s) => ({ ...s, prev: null })), 380);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  useEffect(() => () => {
    if (exitTimer.current) window.clearTimeout(exitTimer.current);
  }, []);

  useHeroParallax(mainRef, ready);

  useEffect(() => {
    document.documentElement.style.setProperty('--scroll-y', '0');
  }, [location.pathname]);

  useThemeMode();
  useEffect(() => {
    document.documentElement.dataset.textScale = uiTextScale;
  }, [uiTextScale]);
  useVisualViewport();

  useEffect(() => {
    if (import.meta.env.DEV) bootMark('layout-mount');
    void init();
  }, [init]);

  const bootLogged = useRef(false);
  const pendingTapRef = useRef<NotificationTapPayload | null>(null);
  const lastTapRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const runNotificationTap = (payload: NotificationTapPayload | null) => {
    if (!payload) return;
    if (!useAppStore.getState().ready) {
      pendingTapRef.current = payload;
      return;
    }
    // 原生桥与通知插件 onAction 可能对同一次点击各触发一次：短窗口内按动作+通知 id 去重
    const key = `${payload.actionId}|${payload.followupId}|${payload.notificationId ?? ''}|${payload.route}`;
    const now = Date.now();
    if (key === lastTapRef.current.key && now - lastTapRef.current.at < 1500) return;
    lastTapRef.current = { key, at: now };

    if (payload.actionId === 'done' || payload.actionId === 'snooze') {
      if (payload.followupId && applyFollowupAction(payload.actionId, payload.followupId)) return;
      openNotifications();
      return;
    }
    if (payload.route === '__notifications__') {
      openNotifications();
      return;
    }
    if (payload.route) navigate(payload.route);
  };
  const runTapRef = useRef(runNotificationTap);
  runTapRef.current = runNotificationTap;

  useEffect(() => {
    if (!ready || !pendingTapRef.current) return;
    const p = pendingTapRef.current;
    pendingTapRef.current = null;
    runTapRef.current(p);
  }, [ready]);

  useEffect(() => {
    // 冷启动点击系统通知：MainActivity 在 Web 就绪后回调这里
    window.__onNativeNotificationTap = (raw: string) => {
      runTapRef.current(parseNativeNotificationPayload(raw));
    };
    let unlisten: (() => void) | undefined;
    let disposed = false;
    if (isTauri()) {
      void import('@tauri-apps/plugin-notification')
        .then(async (plugin) => {
          if (disposed) return;
          const l = await plugin.onAction((event) => {
            runTapRef.current(parsePluginAction(event.actionId, event.notification));
          });
          unlisten = () => { void l.unregister(); };
        })
        .catch(() => {});
    }
    return () => {
      disposed = true;
      delete window.__onNativeNotificationTap;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    // 点空白处收起软键盘（输入框 / 按钮 / 标签自身不处理，避免误收）
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t.closest('input, textarea, select, label, button, a, [contenteditable="true"]')) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
        active.blur();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (import.meta.env.DEV && !bootLogged.current) { bootLogged.current = true; bootReport(); }
    // 到期提醒不抢首屏：等首页首帧渲染完再查，避免和首屏抢主线程
    const dueTimer = window.setTimeout(() => { void notifyDueFollowups(); }, 500);
    const scheduleTimer = window.setTimeout(() => { void scheduleUpcomingFollowups(); }, 1800);
    return () => {
      window.clearTimeout(dueTimer);
      window.clearTimeout(scheduleTimer);
    };
  }, [ready]);

  const checkAppUpdate = useUpdateStore((s) => s.check);
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => { void checkAppUpdate(false); }, 1800);
    return () => window.clearTimeout(timer);
  }, [ready, checkAppUpdate]);

  if (!ready) {
    // 启动只保留「加载数据库」这一屏：原生冷启动图与首帧品牌占位均已移除
    return (
      <div className="splash-screen" role="status" aria-label="正在加载数据库">
        <div className="splash-status">
          <BrandMark size={132} glow className="splash-logo" />
          <p className="splash-hint">{bootHint || '正在加载数据库…'}</p>
        </div>
      </div>
    );
  }

  const activeTabPath: string | null = (() => {
    // 设置 / 指南 / 官网属于工具页，不归属某个 Tab，避免底栏错误高亮「工作台」
    if (['/settings', '/guide', '/official'].some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`))) {
      return null;
    }
    const hit = MOBILE_NAV_ITEMS.find((i) => i.path !== '/' && location.pathname.startsWith(i.path));
    return hit ? hit.path : '/';
  })();

  return (
    <div className="app-shell flex h-svh w-full flex-col overflow-hidden bg-surface">
      {/* 顶部通栏：仅桌面端 */}
      <header className="relative z-20 hidden h-14 shrink-0 items-center gap-2 border-b border-border bg-card/80 px-5 backdrop-blur-xl lg:flex">
        <button
          type="button"
          className="flex items-center gap-2 rounded-lg transition-opacity active:opacity-70"
          onClick={() => { haptic(); navigate('/'); }}
          title={`${BRAND_NAME} · ${BRAND_TAGLINE}`}
        >
          <div className="flex size-8 items-center justify-center overflow-hidden rounded-[10px] shadow-[var(--shadow-card)]">
            <BrandMark size={32} />
          </div>
          <span className="flex flex-col items-start leading-none">
            <span className="text-base font-semibold tracking-tight">{BRAND_NAME}</span>
            <span className="mt-[3px] text-[0.75rem] font-medium text-ink-faint">{BRAND_TAGLINE}</span>
          </span>
        </button>
        <nav className="ml-2 hidden items-center gap-1 md:flex">
          {NAV_ITEMS.filter((i) => !i.adminOnly || role === 'admin').map((item) => {
            const active = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={cn(
                  'h-9 rounded-full px-3.5 text-sm font-medium transition-colors',
                  active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={() => { haptic(); openCommandPalette(); }}
          className="ml-auto flex h-9 w-56 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-[0.8125rem] text-ink-faint transition-colors hover:border-primary/40 hover:text-ink-soft"
          title="全局搜索（Ctrl/⌘ + K）"
        >
          <IcSearch size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">搜索页面 / 案例 / 疾病</span>
          <kbd className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[0.625rem] leading-none">⌘K</kbd>
        </button>
      </header>

      <PersistBanner />

      <div className="flex min-h-0 w-full flex-1">
        {/* 左侧侧栏（lg 以上） */}
        <aside className="hidden w-56 shrink-0 flex-col gap-1 border-r border-border bg-card/60 p-3 lg:flex">
          {NAV_ITEMS.filter((i) => !i.adminOnly || role === 'admin').map((item) => {
            const active = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={cn('desktop-side-item', active && 'is-active')}
                title={item.desc}
              >
                <Icon size={19} className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          <div className="mt-auto space-y-1 px-2 text-[0.8125rem] text-muted-foreground">
            <a
              href={OFFICIAL_SITE}
              onClick={(e) => { e.preventDefault(); void openExternal(OFFICIAL_SITE); }}
              className="inline-block py-2 hover:text-primary hover:underline"
            >
              zptheme.com
            </a>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <main ref={mainRef} className="relative min-w-0 flex-1 overflow-hidden">
            {layer.prev ? <PageLayer key={layer.prev.key} loc={layer.prev} dir={layer.dir} phase="exit" /> : null}
            <PageLayer key={layer.cur.key} loc={layer.cur} dir={layer.dir} phase="enter" />
          </main>
        </div>
      </div>

      {/* 底部导航（lg 以下）：4 Tab 毛玻璃胶囊，仅当前选中项凸起渐变圆球 + 弹簧滑块 */}
      <nav aria-label="主导航" className="app-nav lg:hidden">
        <div className="nav-glass">
          {MOBILE_NAV_ITEMS.map((item) => {
            const active = activeTabPath === item.path;
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => { haptic(); navigate(item.path); }}
                className={cn('nav-tab', active && 'is-active')}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active-orb"
                    aria-hidden
                    className="nav-active-orb"
                    transition={{ type: 'spring', stiffness: 480, damping: 30 }}
                  />
                )}
                <motion.span
                  className="nav-ico"
                  whileTap={{ scale: 0.86 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 26 }}
                >
                  <Icon size={22} strokeWidth={active ? 2.15 : 1.8} />
                </motion.span>
                <span className="nav-label">{item.short ?? item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <Toaster />
      <NoticeBanner />
      <CommandPalette />
      <MobileOverlays />
      <UpdateDialog />
    </div>
  );
};