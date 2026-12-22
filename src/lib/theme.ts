// 主题（浅色 / 深色 / 跟随系统）
// ⚠️ 全项目只有 SQLite 一种数据形态：主题和其余界面偏好一样存在 settings 表（ui:theme），
//    **不使用 next-themes** —— 它默认会把主题写进 localStorage，属于第二种存储形式。
//    · 落库：writePref('theme', mode) → upsert 到 settings 表
//    · 生效：给 <html> 加/去 .dark 类（tailwind-theme.css 的深色 token 挂在 .dark 上）
// EXPORTS: ThemeMode, THEME_PREF_KEY, resolveTheme, applyTheme, setThemeMode, useThemeMode
import { useEffect, useLayoutEffect, useState } from 'react';
import { usePref, writePref } from '@/lib/prefs';

export type ThemeMode = 'light' | 'dark' | 'system';

/** 偏好 key（prefs 层自动加 "ui:" 前缀） */
export const THEME_PREF_KEY = 'theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(DARK_QUERY).matches;
}

/** 把模式解析成实际明暗 */
export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return mode;
}

/** 应用到 DOM：<html class="dark"> + color-scheme（原生控件/滚动条跟着变） */
export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(mode);
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
}

/** 切换主题：立即落库 SQLite 并同步 DOM */
export function setThemeMode(mode: ThemeMode): void {
  writePref(THEME_PREF_KEY, mode);
  applyTheme(mode);
}

/**
 * 响应式主题：读取 SQLite 里的模式，跟随系统时监听系统配色变化。
 * 用 useLayoutEffect 应用，避免首帧闪一下默认主题。
 */
export function useThemeMode(): {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  setMode: (next: ThemeMode) => void;
} {
  const [mode, setMode] = usePref<ThemeMode>(THEME_PREF_KEY, 'system');
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 用 readPref 的当前值判断，避免 resolveTheme 在渲染期读 matchMedia 造成不纯
  const resolved: 'light' | 'dark' =
    mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useLayoutEffect(() => {
    applyTheme(mode);
  }, [mode, systemDark]);

  return { mode, resolved, setMode: setThemeMode };
}
