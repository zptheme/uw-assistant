// 启动阶段提示：数据库首次初始化（装载知识库）时，启动页 Logo 下方显示一句轻提示。
// 只在「本机还没有数据库文件」时触发；已有库的正常冷启动不会闪现任何文字。
// EXPORTS: setBootHint, getBootHint, useBootHint
import { useSyncExternalStore } from 'react';

let hint = '';
const listeners = new Set<() => void>();

export function setBootHint(next: string): void {
  if (hint === next) return;
  hint = next;
  listeners.forEach((cb) => cb());
}

export function getBootHint(): string {
  return hint;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useBootHint(): string {
  return useSyncExternalStore(subscribe, getBootHint, getBootHint);
}