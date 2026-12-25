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

/** 只把「文字输入类」控件视为会唤起软键盘的对象（排除按钮、文件选择、勾选等） */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return true;
  if (target.tagName !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return ['text', 'search', 'email', 'number', 'tel', 'url', 'password'].includes(type);
}

export function useVisualViewport(): void {
  useEffect(() => {
    const root = document.documentElement;
    /** 只有触屏设备才把「高度骤降」当键盘：桌面端拖小窗口不应隐藏底部导航 */
    const coarse = window.matchMedia('(pointer: coarse)');

    let raf = 0;
    let blurTimer = 0;
    let screenBase = readVisualViewportHeight();
    let baseWidth = window.innerWidth;

    const apply = () => {
      raf = 0;
      const vv = window.visualViewport;
      const height = Math.max(0, Math.round(vv ? vv.height : window.innerHeight));
      const top = Math.max(0, Math.round(vv ? vv.offsetTop : 0));
      const width = window.innerWidth;

      const rawNative = coarse.matches && typeof window.__nativeKb === 'number' ? window.__nativeKb : 0;
      const dpr = window.devicePixelRatio || 1;
      // 兼容旧原生：历史版本 __nativeKb 直接推物理像素；若数值明显大于半屏，按 DPR 折算成 CSS 像素，
      // 避免在 3x 屏上把键盘高度放大 3 倍、把页面压成半屏（输入框与键盘之间出现 100px 左右空白）。
      // 新原生 MainActivity 已按 density 折算，数值不会触发这里的兜底。
      const nativeKb = rawNative > Math.max(screenBase, height) * 0.55 && dpr > 1.1
        ? Math.round(rawNative / dpr)
        : Math.round(rawNative);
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
    /** 全局兜底：任意文字输入控件聚焦即标记 kb-focus，隐藏底栏并收紧底部留白 */
    const onFocusIn = (e: FocusEvent) => {
      if (isTextEntry(e.target)) root.classList.add('kb-focus');
    };
    const onFocusOut = () => {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (!isTextEntry(document.activeElement)) root.classList.remove('kb-focus');
      }, 80);
    };

    apply();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', reset);
    // 原生键盘高度变化（Android APP）→ 重算一次 kb-open 标记
    window.addEventListener('native-kb', schedule);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(blurTimer);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', reset);
      window.removeEventListener('native-kb', schedule);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.classList.remove('kb-open');
      root.classList.remove('kb-focus');
      root.style.removeProperty('--app-vv-height');
      root.style.removeProperty('--app-vv-top');
    };
  }, []);
}

export { KB_THRESHOLD, WIDTH_TOLERANCE };
