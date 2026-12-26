// 统一浮层返回栈：所有弹窗 / 底部面板打开时登记，Android 返回键 / 侧滑返回优先关闭最上层。
// 不依赖历史栈，避免和 React Router 的页面后退互相污染。
// EXPORTS: useOverlayBack, handleOverlayBack, installOverlayBackBridge
import { useEffect, useRef } from 'react';

interface OverlayEntry {
  id: number;
  close: () => void;
  /** 不可关闭（如下载中 / 保存成功确认）：吞掉返回键但不关闭 */
  block: boolean;
}

const stack: OverlayEntry[] = [];
let seq = 0;

function syncDom(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('overlay-open', stack.length > 0);
}

/** 供原生返回键调用：true 表示已被浮层消费 */
export function handleOverlayBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  if (top.block) return true;
  stack.pop();
  syncDom();
  top.close();
  return true;
}

export interface OverlayBackOptions {
  /** 是否吞掉返回键但禁止关闭（例如更新下载中、提交成功提示） */
  block?: boolean;
  /** 打开浮层时先把软键盘收起，默认开 */
  dismissKeyboard?: boolean;
}

/** 在任意弹窗 / 底部面板内调用：打开即入栈，关闭自动出栈 */
export function useOverlayBack(
  open: boolean,
  onClose: () => void,
  opts?: OverlayBackOptions,
): void {
  const closeRef = useRef(onClose);
  const block = !!opts?.block;
  const dismissKeyboard = opts?.dismissKeyboard !== false;

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    if (dismissKeyboard && typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
        active.blur();
      }
    }
    const entry: OverlayEntry = {
      id: ++seq,
      close: () => closeRef.current(),
      block,
    };
    stack.push(entry);
    syncDom();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (stack[stack.length - 1] !== entry) return;
      e.preventDefault();
      e.stopPropagation();
      if (!entry.block) closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      syncDom();
    };
  }, [open, block, dismissKeyboard]);
}

declare global {
  interface Window {
    /** Android 返回键桥（MainActivity 通过 evaluateJavascript 调用） */
    __handleAndroidBack?: () => 'handled' | 'pass';
    /** 冷启动通知点击桥（MainActivity 投递原始通知载荷） */
    __onNativeNotificationTap?: (raw: string) => void;
  }
}

export function installOverlayBackBridge(): void {
  if (typeof window === 'undefined') return;
  window.__handleAndroidBack = () => (handleOverlayBack() ? 'handled' : 'pass');
}