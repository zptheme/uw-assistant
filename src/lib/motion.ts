// 统一的动效曲线与时长（规范第 10 节）：250 / 220 / 300 / 350 / 150ms，ease-out。
// 禁止弹跳、闪烁、炫光、粒子与无限旋转装饰；组件层统一引用这里，不再散写时长。

/** 规范 ease-out（无回弹） */
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/** 标准进出曲线（保留给需要对称的场景） */
export const EASE_IN_OUT = [0.4, 0, 0.2, 1] as const;

/** 页面切换：250ms 淡入 + 上移 8px */
export const PAGE_TRANSITION = { duration: 0.25, ease: EASE_OUT } as const;

/** 卡片出现：220ms */
export const CARD_IN = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.22, ease: EASE_OUT },
} as const;

/** 结果卡片：300ms */
export const RESULT_IN = { duration: 0.3, ease: EASE_OUT } as const;

/** 按下反馈：150ms */
export const PRESS_MS = 150;
