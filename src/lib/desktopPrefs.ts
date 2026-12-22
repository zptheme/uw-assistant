// 桌面壳层（Electron）偏好：开机自启 / 关闭到托盘
// ⚠️ 全项目只有 SQLite 一种数据形态：这两个值同样存在 settings 表（ui: 前缀），
//    主进程不写任何配置文件，只保留一份内存镜像用于「窗口关闭」与「托盘右键菜单」。
//    · 启动：读 SQLite → pushDesktopPrefs() 回灌主进程
//    · 托盘菜单改动：主进程推 pref:tray-change → 这里写回 SQLite
// EXPORTS: DESKTOP_PREFS, desktopPrefsAvailable, pushDesktopPrefs, initDesktopPrefs
import { electronPrefsApi, isElectron } from '@/lib/platform';
import { readPref, writePref } from '@/lib/prefs';

/** 偏好 key（prefs 层会自动加 "ui:" 前缀；默认值：不自启、关闭到托盘） */
export const DESKTOP_PREFS = {
  autoStart: { key: 'desktop:auto-start', fallback: false },
  minimizeToTray: { key: 'desktop:minimize-tray', fallback: true },
} as const;

const TRAY_KEY_MAP: Record<string, string> = {
  autoStart: DESKTOP_PREFS.autoStart.key,
  minimizeToTray: DESKTOP_PREFS.minimizeToTray.key,
};

export function desktopPrefsAvailable(): boolean {
  return isElectron() && typeof electronPrefsApi() !== 'undefined';
}

function snapshot(): { autoStart: boolean; minimizeToTray: boolean } {
  return {
    autoStart: readPref<boolean>(DESKTOP_PREFS.autoStart.key, DESKTOP_PREFS.autoStart.fallback),
    minimizeToTray: readPref<boolean>(DESKTOP_PREFS.minimizeToTray.key, DESKTOP_PREFS.minimizeToTray.fallback),
  };
}

/** 把 SQLite 里的桌面偏好推给主进程（启动时一次；设置页改动后再推一次） */
export function pushDesktopPrefs(): void {
  const api = electronPrefsApi();
  if (!isElectron() || !api) return;
  api.sync(snapshot());
}

/** 启动时调用：回灌主进程 + 订阅托盘菜单改动并落库。返回清理函数。 */
export function initDesktopPrefs(): () => void {
  const api = electronPrefsApi();
  if (!isElectron() || !api) return () => undefined;
  pushDesktopPrefs();
  return api.onTrayChange((patch) => {
    for (const [from, key] of Object.entries(TRAY_KEY_MAP)) {
      const value = (patch as Record<string, unknown>)[from];
      if (typeof value === 'boolean') writePref(key, value);
    }
  });
}
