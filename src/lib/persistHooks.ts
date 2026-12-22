// 关闭 / 切后台时的落盘兜底钩子
//
// 此前只有「退出程序」按钮会落盘，直接点窗口的 ×、Alt+F4、切到后台被系统回收、刷新页面
// 全都靠 500ms 防抖碰运气 —— 最后几 KB 改动说没就没。这里把四条关闭路径都接上。
//
// 注意：落盘是异步的，但 pagehide / visibilitychange 里无法 await，只能是「尽力触发」；
// Tauri 的窗口关闭事件支持 preventDefault，可以真正等到写完再关 —— 那条路径才是硬保证。
//
// EXPORTS: installPersistHooks
import { persistNow } from '@/db/database';
import { isTauri } from './platform';

export function installPersistHooks(): () => void {
  const flush = (): void => {
    void persistNow();
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') flush();
  };

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onVisibility);

  let unlistenClose: (() => void) | null = null;
  if (isTauri()) {
    void (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        const un = await win.onCloseRequested(async (event) => {
          // 默认放行会让窗口在落盘完成前就销毁，异步 IPC 直接被截断 → 先拦下来
          event.preventDefault();
          try {
            await persistNow();
          } catch {
            /* 落盘失败也不能把用户锁在应用里：交给退出流程去提示/另存 */
          }
          try {
            await win.destroy();
          } catch {
            // 缺 core:window:allow-destroy 权限时退而求其次
            const { exit } = await import('@tauri-apps/api/app');
            await exit(0);
          }
        });
        unlistenClose = un;
      } catch {
        /* 权限不足或版本不支持时静默降级：仍有 2s 强制 flush 与退出按钮兜底 */
      }
    })();
  }

  return () => {
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onVisibility);
    unlistenClose?.();
  };
}
