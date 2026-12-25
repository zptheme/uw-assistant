// 在线更新状态：GitHub 检查版本 → 弹窗提示 → 应用内下载 APK（优先 OSS，失败回退 GitHub）→ 调起系统安装器。
// 设置页「检查更新」与 Layout 启动静默检查共用这一份状态。
// EXPORTS: useUpdateStore
import { create } from 'zustand';
import { toast } from 'sonner';
import { APP_VERSION } from '@/lib/brand';
import { isAndroid, isTauri } from '@/lib/platform';
import { openExternal } from '@/lib/openExternal';
import {
  cancelUpdateDownload, downloadUpdateApk, fetchLatestRelease, installUpdateApk, type AppRelease,
} from '@/services/appUpdate';

export type UpdatePhase = 'idle' | 'checking' | 'available' | 'downloading' | 'installing' | 'permission' | 'error';

interface UpdateStore {
  open: boolean;
  phase: UpdatePhase;
  release: AppRelease | null;
  progress: number;
  downloaded: number;
  total: number;
  error: string | null;
  apkPath: string | null;
  cancelling: boolean;
  check: (manual?: boolean) => Promise<void>;
  startUpdate: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  retryInstall: () => Promise<void>;
  dismiss: () => void;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e || '更新失败');
}

function isCancelled(e: unknown): boolean {
  const msg = errText(e).toLowerCase();
  return msg.includes('update_cancelled') || msg.includes('取消');
}

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  open: false,
  phase: 'idle',
  release: null,
  progress: 0,
  downloaded: 0,
  total: 0,
  error: null,
  apkPath: null,
  cancelling: false,

  check: async (manual = false) => {
    const { phase } = get();
    if (phase === 'checking' || phase === 'downloading' || phase === 'installing') return;
    if (manual) set({ phase: 'checking' });
    try {
      const release = await fetchLatestRelease();
      if (!release) {
        if (manual) toast.success(`当前已是最新版本 v${APP_VERSION}`);
        set({ phase: 'idle' });
        return;
      }
      set({
        open: true,
        phase: 'available',
        release,
        error: null,
        progress: 0,
        downloaded: 0,
        total: release.apkSize,
        apkPath: null,
        cancelling: false,
      });
    } catch (e) {
      set({ phase: 'idle' });
      if (manual) toast.error(errText(e));
    }
  },

  startUpdate: async () => {
    const { release, phase } = get();
    if (!release || phase === 'downloading' || phase === 'installing') return;

    // 非 Android（网页预览 / 桌面端）：不在应用内安装，直接打开下载地址兜底
    if (!isTauri() || !isAndroid()) {
      try {
        await openExternal(release.apkUrl || release.htmlUrl);
      } catch (e) {
        toast.error(errText(e));
      }
      return;
    }

    set({
      phase: 'downloading',
      error: null,
      progress: 0,
      downloaded: 0,
      total: release.apkSize,
      apkPath: null,
      cancelling: false,
    });
    try {
      const path = await downloadUpdateApk(release, (downloaded, total) => {
        set((s) => ({
          downloaded,
          total: total || s.total,
          progress: total > 0 ? Math.min(1, downloaded / total) : -1,
        }));
      });
      set({ apkPath: path, phase: 'installing', progress: 1, cancelling: false });
      try {
        await installUpdateApk(path);
        toast.success('已调起系统安装，请按提示完成更新');
        set({ open: false, phase: 'idle', cancelling: false });
      } catch (e) {
        const msg = errText(e);
        if (msg.includes('permission_required')) {
          set({
            phase: 'permission',
            error: '请在系统设置中允许「保鉴」安装应用，返回后点击下方「继续安装」',
          });
          return;
        }
        throw e;
      }
    } catch (e) {
      if (isCancelled(e)) {
        set({
          phase: 'available',
          error: null,
          progress: 0,
          downloaded: 0,
          total: release.apkSize,
          apkPath: null,
          cancelling: false,
        });
        return;
      }
      set({ phase: 'error', error: errText(e), cancelling: false });
    }
  },

  cancelDownload: async () => {
    const { phase } = get();
    if (phase !== 'downloading') return;
    set({ cancelling: true });
    try {
      await cancelUpdateDownload();
    } catch (e) {
      set({ cancelling: false });
      toast.error(errText(e));
    }
  },

  retryInstall: async () => {
    const { apkPath, phase } = get();
    if (!apkPath || phase === 'installing' || phase === 'downloading') return;
    set({ phase: 'installing', error: null });
    try {
      await installUpdateApk(apkPath);
      toast.success('已调起系统安装，请按提示完成更新');
      set({ open: false, phase: 'idle' });
    } catch (e) {
      const msg = errText(e);
      if (msg.includes('permission_required')) {
        set({
          phase: 'permission',
          error: '请在系统设置中允许「保鉴」安装应用，返回后点击下方「继续安装」',
        });
        return;
      }
      set({ phase: 'error', error: msg });
    }
  },

  dismiss: () => {
    const { phase } = get();
    if (phase === 'downloading' || phase === 'installing') return;
    set({ open: false, phase: 'idle', error: null, cancelling: false });
  },
}));