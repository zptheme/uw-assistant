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

// 每次「立即更新」对应一个 run；取消或重试后旧下载的进度与结果一律忽略，
// 避免 Rust 侧延迟返回时把界面重新拉回下载/安装状态。
let runSeq = 0;

const IDLE_DOWNLOAD_STATE = {
  error: null as string | null,
  progress: 0,
  downloaded: 0,
  apkPath: null as string | null,
};

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  open: false,
  phase: 'idle',
  release: null,
  progress: 0,
  downloaded: 0,
  total: 0,
  error: null,
  apkPath: null,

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
        ...IDLE_DOWNLOAD_STATE,
        total: release.apkSize,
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

    const run = ++runSeq;
    set({
      phase: 'downloading',
      ...IDLE_DOWNLOAD_STATE,
      total: release.apkSize,
    });
    try {
      const path = await downloadUpdateApk(release, (downloaded, total) => {
        if (runSeq !== run) return;
        set((s) => {
          if (s.phase !== 'downloading') return s;
          return {
            downloaded,
            total: total || s.total,
            progress: total > 0 ? Math.min(1, downloaded / total) : -1,
          };
        });
      });
      if (runSeq !== run) return;
      set({ apkPath: path, phase: 'installing', progress: 1 });
      try {
        await installUpdateApk(path);
        if (runSeq !== run) return;
        toast.success('已调起系统安装，请按提示完成更新');
        set({ open: false, phase: 'idle' });
      } catch (e) {
        if (runSeq !== run) return;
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
      if (runSeq !== run) return;
      if (isCancelled(e)) {
        set({
          phase: 'available',
          ...IDLE_DOWNLOAD_STATE,
          total: release.apkSize,
        });
        return;
      }
      set({ phase: 'error', error: errText(e) });
    }
  },

  cancelDownload: async () => {
    const { phase, release } = get();
    if (phase !== 'downloading') return;
    // 先让界面立即回到「可重新更新」，不等 Rust 侧收尾；取消命令后台发出，
    // 旧下载通过 runSeq 作废，不会再把界面切回下载中/弹出安装。
    runSeq += 1;
    set({
      phase: 'available',
      ...IDLE_DOWNLOAD_STATE,
      total: release?.apkSize ?? 0,
    });
    try {
      await cancelUpdateDownload();
      toast.success('已取消下载');
    } catch (e) {
      toast.error(errText(e));
    }
  },

  retryInstall: async () => {
    const { apkPath, phase } = get();
    if (!apkPath || phase === 'installing' || phase === 'downloading') return;
    const run = runSeq;
    set({ phase: 'installing', error: null });
    try {
      await installUpdateApk(apkPath);
      if (runSeq !== run) return;
      toast.success('已调起系统安装，请按提示完成更新');
      set({ open: false, phase: 'idle' });
    } catch (e) {
      if (runSeq !== run) return;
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
    runSeq += 1;
    set({ open: false, phase: 'idle', error: null });
  },
}));
