// 应用偏好（UI 状态）统一落到 SQLite settings 表：全项目只有 SQLite 一种数据形态，
// 不再使用 localStorage / sessionStorage / IndexedDB 承载任何应用数据。
// 说明：偏好 key 统一加 "ui:" 前缀，与业务设置（reminderAdvance 等业务键）区分开。
// EXPORTS: readPref, writePref, usePref
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useAppStore } from '@/stores/app-store';
import { repos, upsertSetting } from '@/db/repositories';

const PREFIX = 'ui:';

// 偏好写入后通知所有 usePref 订阅者重渲染（否则页面内开关等受控组件不会即时更新）
const prefListeners = new Set<() => void>();
let prefVersion = 0;

function subscribePrefs(cb: () => void): () => void {
  prefListeners.add(cb);
  return () => { prefListeners.delete(cb); };
}

function getPrefVersion(): number {
  return prefVersion;
}

const withPrefix = (key: string): string => `${PREFIX}${key}`;

/** 读取偏好（非响应式；用于事件回调或 useState 初始化） */
export function readPref<T>(key: string, fallback: T): T {
  const k = withPrefix(key);
  const row = repos.settings.list().find((s) => s.key === k && !s.deleted_at);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

/** 写入偏好（DB 层 upsert，杜绝 settings.key UNIQUE 竞态；内存按 DB 回读行精确镜像） */
export function writePref<T>(key: string, value: T): void {
  const k = withPrefix(key);
  upsertSetting(k, value);
  prefVersion += 1;
  prefListeners.forEach((cb) => cb());
  // 偏好直接来自 settings 表（仓储），无需内存镜像：读时实时取，订阅者由上面的版本号驱动更新。
}

/**
 * 响应式偏好：值变化时组件自动重渲染（数据库加载完成后也会自动补上保存过的值）。
 * 仅用于基本类型（boolean / string / number）；数组或对象请用 readPref + writePref。
 */
export function usePref<T extends boolean | string | number>(
  key: string,
  fallback: T,
): [T, (next: T | ((prev: T) => T)) => void] {
  useSyncExternalStore(subscribePrefs, getPrefVersion, () => 0);
  const raw = repos.settings.list().find((x) => x.key === withPrefix(key) && !x.deleted_at)?.value;
  const value = useMemo<T>(() => {
    if (raw === undefined) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }, [raw, fallback]);
  const set = useCallback((next: T | ((prev: T) => T)) => {
    const cur = readPref<T>(key, fallback);
    writePref(key, typeof next === 'function' ? (next as (prev: T) => T)(cur) : next);
  }, [key, fallback]);
  return [value, set];
}
