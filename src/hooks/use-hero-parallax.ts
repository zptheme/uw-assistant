// 顶部视差 + 下拉回弹：把滚动量/下拉量写进 CSS 变量，由 app-design.css 的 .hero-* 消费。
// 只监听滚动容器（mobile 的 <main>），rAF 合帧；touch 在容器已到顶部时才进入「下拉」状态，
// 松手立刻撤掉 is-pulling，触发 CSS 里的回弹曲线。
// EXPORTS: useHeroParallax
import { useEffect, type RefObject } from 'react';
import { isKeyboardGestureLocked } from '@/lib/swipeDismiss';

const MAX_PULL = 150; // 下拉最多放大到 ~1.21，再用力也不继续涨
const PULL_DAMP = 0.55;

export function useHeroParallax(ref: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;

    /** 页面层是各自的滚动容器（转场时两层并存），scroll/touch 用捕获阶段在 main 上统一接 */
    const scrollerOf = (target: EventTarget | null): HTMLElement | null => {
      let node = target as HTMLElement | null;
      while (node && node !== el) {
        const style = getComputedStyle(node);
        if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
        node = node.parentElement;
      }
      return null;
    };

    let raf = 0;
    let pendingTop = 0;
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof HTMLElement) pendingTop = Math.max(0, target.scrollTop);
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        root.style.setProperty('--scroll-y', String(pendingTop));
      });
    };

    let startY = 0;
    let pulling = false;
    const onTouchStart = (e: TouchEvent) => {
      if (isKeyboardGestureLocked()) {
        pulling = false;
        return;
      }
      const scroller = scrollerOf(e.target);
      if (!scroller || scroller.scrollTop > 0 || e.touches.length !== 1) {
        pulling = false;
        return;
      }
      startY = e.touches[0].clientY;
      pulling = true;
      root.classList.add('is-pulling');
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!pulling || isKeyboardGestureLocked()) return;
      const dy = (e.touches[0].clientY - startY) * PULL_DAMP;
      if (dy <= 0) {
        root.style.setProperty('--pull', '0');
        return;
      }
      root.style.setProperty('--pull', Math.min(MAX_PULL, dy).toFixed(1));
    };
    const onTouchEnd = () => {
      if (!pulling) return;
      pulling = false;
      root.classList.remove('is-pulling');
      root.style.setProperty('--pull', '0');
    };

    el.addEventListener('scroll', onScroll, { capture: true, passive: true });
    el.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    el.addEventListener('touchmove', onTouchMove, { capture: true, passive: true });
    el.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener('scroll', onScroll, { capture: true });
      el.removeEventListener('touchstart', onTouchStart, { capture: true });
      el.removeEventListener('touchmove', onTouchMove, { capture: true });
      el.removeEventListener('touchend', onTouchEnd, { capture: true });
      el.removeEventListener('touchcancel', onTouchEnd, { capture: true });
      root.classList.remove('is-pulling');
      root.style.removeProperty('--pull');
      root.style.removeProperty('--scroll-y');
    };
  }, [ref, enabled]);
}

export default useHeroParallax;
