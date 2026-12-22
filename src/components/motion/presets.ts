// 动效参数单源：全套 motion 组件共用同一组弹簧与缓动，动起来像「一套东西」。
// EXPORTS: SPRING, SPRING_SOFT, SPRING_SNAPPY, EASE_OUT, prefersReducedMotion

export const SPRING = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.9 };
export const SPRING_SOFT = { type: 'spring' as const, stiffness: 300, damping: 30 };
export const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 560, damping: 32 };
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/** 系统开启「减少动态效果」时，位移动画退化为淡入淡出 */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}