// 移动端下拉关闭手势的统一判定：
// · 只从面板顶部触区（抓手 + 标题行）开始拖拽，内部列表滚动、输入框、按钮不抢手势；
// · 桌面鼠标默认不触发，避免误拖文字；
// · 软键盘展开时（html.kb-open / html.kb-focus）禁用，避免输入时空格/输入法手势冲突；
// · 松手判定统一：下拉超过面板高度约 1/3（限制在 96~180px）或快速下滑即关闭，否则弹回。
// EXPORTS: startSwipeDown, shouldDismissSwipe, isKeyboardGestureLocked, SWIPE_TOP_ZONE
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { DragControls, PanInfo } from 'framer-motion';

export const SWIPE_TOP_ZONE = 64;

const INTERACTIVE_SELECTOR =
  'button,a,input,textarea,select,label,[role="button"],[contenteditable="true"]';

/** 软键盘或文本输入聚焦期间，禁用下拉/横滑类手势 */
export function isKeyboardGestureLocked(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  return root.classList.contains('kb-open') || root.classList.contains('kb-focus');
}

export function startSwipeDown(
  e: ReactPointerEvent,
  panel: HTMLElement | null,
  controls: DragControls,
  opts?: { enabled?: boolean; zone?: number },
): void {
  if (opts?.enabled === false) return;
  if (isKeyboardGestureLocked()) return;
  if (typeof window === 'undefined') return;
  // 触屏设备可能上报 pointerType=touch/pen；桌面鼠标只在粗指针设备上生效
  if (e.pointerType === 'mouse' && !window.matchMedia?.('(pointer: coarse)').matches) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest(INTERACTIVE_SELECTOR)) return;
  if (!panel) return;
  const rect = panel.getBoundingClientRect();
  const zone = opts?.zone ?? SWIPE_TOP_ZONE;
  if (e.clientY - rect.top > zone) return;
  controls.start(e);
}

export function shouldDismissSwipe(info: PanInfo, panel: HTMLElement | null): boolean {
  if (isKeyboardGestureLocked()) return false;
  const height = panel?.getBoundingClientRect().height ?? 0;
  const distance = Math.min(180, Math.max(96, height * 0.32));
  if (info.offset.y > distance) return true;
  if (info.velocity.y > 700 && info.offset.y > 24) return true;
  return false;
}