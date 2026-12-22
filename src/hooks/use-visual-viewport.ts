// 让移动端页面高度跟随「可视视口（visualViewport）」而不是静态 svh。
// 为什么必须这么干：100svh 是浏览器 UI 决定的一次性静态值，软键盘弹出时它「不会变」，
// 于是 .page-fill 仍按未弹键盘的高度排版，输入框被顶到键盘后面（再叠加 fixed bottom-0
// 的底部导航压上去，就彻底点不到了）。
//
// 换算规则全部收在 viewport-math.ts（纯函数、可单测）：键盘高度只扣一次，
// 且基准高度只在键盘确实关闭时更新，动画中途绝不追着缩小值跑。
//
// 只写 CSS 变量与 html 标记，不触发 React 重渲染（输入时不掉帧）：
//   --app-vv-height  页面可用高度（px，已扣键盘；唯一高度来源）
//   --app-vv-top     可视视口相对布局视口的偏移
//   html.kb-open     键盘展开标记
//
// 第三路（Android APP）：targetSdk 35+ 强制 edge-to-edge 后，不同 ROM 表现分两种——
//   ① WebView 不缩：vv 不变，靠原生 MainActivity.kt 读 IME insets 推 __nativeKb；
//   ② WebView 跟随缩：vv 已经变小，原生也可能同时推了 __nativeKb。
// ②上若再把 vv 与 kb 各扣一次（472 − 380 = 92px）→ 整页白屏，历史 bug 的成因。
// 现在由 computeViewport 统一判定「谁已经扣过了」，两条信号互为冗余、永不叠加。
// EXPORTS: useVisualViewport, readVisualViewportHeight
import { useEffect } from 'react';
import { computeViewport, KB_THRESHOLD, WIDTH_TOLERANCE } from './viewport-math';

declare global {
  interface Window {
    /** 原生注入的键盘高度（px），浏览器路径下恒为 undefined */
    __nativeKb?: number;
  }
}

export function readVisualViewportHeight(): number {
  const vv = window.visualViewport;
  return Math.max(0, Math.round(vv ? vv.height : window.innerHeight));
}

export function useVisualViewport(): void {
  useEffect(() => {
    const root = document.documentElement;
    /** 只有触屏设备才把「高度骤降」当键盘：桌面端拖小窗口不应隐藏底部导航 */
    const coarse = window.matchMedia('(pointer: coarse)');

    let raf = 0;
    let screenBase = readVisualViewportHeight();
    let baseWidth = window.innerWidth;

    const apply = () => {
      raf = 0;
      const vv = window.visualViewport;
      const height = Math.max(0, Math.round(vv ? vv.height : window.innerHeight));
      const top = Math.max(0, Math.round(vv ? vv.offsetTop : 0));
      const width = window.innerWidth;

      const nativeKb = coarse.matches && typeof window.__nativeKb === 'number' ? window.__nativeKb : 0;
      const widthChanged = Math.abs(width - baseWidth) > WIDTH_TOLERANCE;
      if (widthChanged) baseWidth = width;

      const state = computeViewport({ height, screenBase, nativeKb, coarse: coarse.matches, widthChanged });
      screenBase = state.screenBase;

      root.style.setProperty('--app-vv-height', `${state.usable}px`);
      root.style.setProperty('--app-vv-top', `${top}px`);
      root.classList.toggle('kb-open', state.kbOpen);
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    /** 旋转 / 分屏：基线失效，强制重算 */
    const reset = () => {
      baseWidth = window.innerWidth;
      screenBase = readVisualViewportHeight();
      apply();
    };

    apply();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', reset);
    // 原生键盘高度变化（Android APP）→ 重算一次 kb-open 标记
    window.addEventListener('native-kb', schedule);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', reset);
      window.removeEventListener('native-kb', schedule);
      root.classList.remove('kb-open');
      root.style.removeProperty('--app-vv-height');
      root.style.removeProperty('--app-vv-top');
    };
  }, []);
}

export { KB_THRESHOLD, WIDTH_TOLERANCE };
