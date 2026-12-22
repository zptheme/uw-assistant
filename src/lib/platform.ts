// 运行环境识别：Tauri（桌面/安卓 App） / Electron（Windows EXE） / 浏览器（Web）
// 三端共用同一套 SQLite 文件载体，仅底层落盘位置不同
// EXPORTS: RuntimeKind, isTauri, isElectron, isAndroid, detectRuntime, tauriInvoke, electronApi, electronPrefsApi
export type RuntimeKind = 'tauri' | 'electron' | 'web';

/** Electron 预加载脚本注入的 SQLite 文件桥接 */
export interface ElectronDbBridge {
  readDb: () => Promise<ArrayBuffer | null>;
  writeDb: (bytes: Uint8Array) => Promise<boolean>;
  deleteDb: () => Promise<boolean>;
  dbPath: () => Promise<string>;
  /** 具名副本（恢复前的 .bak）。老壳层没有这几个方法 → 可选，缺失时降级为不生成副本 */
  readNamedDb?: (name: string) => Promise<ArrayBuffer | null>;
  writeNamedDb?: (name: string, bytes: Uint8Array) => Promise<boolean>;
  deleteNamedDb?: (name: string) => Promise<boolean>;
  namedDbPath?: (name: string) => Promise<string>;
}

/** 桌面壳层偏好（开机自启 / 关闭到托盘）：真身存 SQLite，主进程只做内存镜像 */
export interface ElectronPrefsBridge {
  /** 把 SQLite 里的偏好推给主进程（启动时 + 设置页改动后） */
  sync: (prefs: { autoStart: boolean; minimizeToTray: boolean }) => void;
  /** 订阅托盘菜单里的改动，返回取消订阅函数 */
  onTrayChange: (
    cb: (patch: { autoStart?: boolean; minimizeToTray?: boolean }) => void,
  ) => () => void;
}

declare global {
  interface Window {
    electronDB?: ElectronDbBridge;
    electronPrefs?: ElectronPrefsBridge;
  }
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isElectron(): boolean {
  return typeof window !== 'undefined' && typeof window.electronDB !== 'undefined';
}

/** Android 设备（Tauri 安卓壳或手机浏览器）：APP 内更新只在该平台调起 APK 安装器 */
export function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

export function detectRuntime(): RuntimeKind {
  if (isTauri()) return 'tauri';
  if (isElectron()) return 'electron';
  return 'web';
}

/** 调用 Tauri 命令（动态引入，Web 端不会加载该 chunk） */
export async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export function electronApi(): ElectronDbBridge {
  const api = typeof window !== 'undefined' ? window.electronDB : undefined;
  if (!api) throw new Error('Electron 桥接不可用');
  return api;
}

export function electronPrefsApi(): ElectronPrefsBridge | undefined {
  return typeof window !== 'undefined' ? window.electronPrefs : undefined;
}
