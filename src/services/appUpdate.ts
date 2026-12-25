// APP 在线更新：从 GitHub Latest Release 读取版本信息，APK 优先从阿里云 OSS 下载，失败自动回退 GitHub 附件。
// Rust 流式下载 APK，Android 原生插件调起系统安装器。
// GitHub 仓库通过 VITE_GITHUB_REPO（owner/repo）配置；OSS 目录通过 VITE_OSS_APK_BASE 配置。
// EXPORTS: AppRelease, isNewerVersion, fetchLatestRelease, downloadUpdateApk, cancelUpdateDownload, installUpdateApk
import { APP_VERSION, GITHUB_REPO, OSS_APK_BASE } from '@/lib/brand';
import { isTauri, tauriInvoke } from '@/lib/platform';

export interface AppRelease {
  version: string;
  tag: string;
  name: string;
  notes: string[];
  publishedAt: string;
  /** 首选下载地址：阿里云 OSS 的 apk/baojian-<版本>-arm64.apk */
  apkUrl: string;
  /** 回退下载地址：GitHub Release 附件（OSS 未上传、不可读或校验失败时自动使用） */
  fallbackApkUrl?: string;
  apkSize: number;
  sha256?: string;
  htmlUrl: string;
}

export interface UpdateProgressPayload {
  id?: number;
  downloaded: number;
  total: number;
}

interface GhAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  digest?: string;
}

interface GhRelease {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GhAsset[];
  draft?: boolean;
  prerelease?: boolean;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e || '下载失败');
}

/** 只比较数字段（v0.5.1 / 0.5.1-beta 都按 0.5.1 处理） */
function versionParts(v: string): number[] {
  return v.trim().replace(/^v/i, '').split(/[-+]/)[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = versionParts(latest);
  const b = versionParts(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

function parseNotes(body?: string): string[] {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*+•]|\d+[.)]|#+)\s*/, '').replace(/\*\*/g, '').trim())
    .filter(Boolean)
    .slice(0, 12);
}

function pickApkAsset(assets: GhAsset[]): GhAsset | undefined {
  const apks = assets.filter((a) => a.browser_download_url && /\.apk($|\?)/i.test(a.name ?? ''));
  return (
    apks.find((a) => /(arm64|aarch64|universal)/i.test(a.name ?? '') && !/x86/i.test(a.name ?? ''))
    ?? apks[0]
  );
}

/** OSS 安装包命名约定：apk/baojian-<版本>-arm64.apk（与 GitHub Release 附件同名） */
function buildOssApkUrl(version: string): string {
  const safe = version.trim().replace(/[^0-9A-Za-z._-]/g, '');
  return `${OSS_APK_BASE}/baojian-${safe}-arm64.apk`;
}

function isCancelledError(e: unknown): boolean {
  const msg = errText(e).toLowerCase();
  return msg.includes('update_cancelled') || msg.includes('取消');
}

/** 查询 GitHub 最新正式版；没有更新（或最新版是草稿/预发布）返回 null */
export async function fetchLatestRelease(): Promise<AppRelease | null> {
  const repo = GITHUB_REPO.trim();
  if (!repo) throw new Error('尚未配置 GitHub 更新仓库');

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 15000);
  try {
    let res: Response;
    try {
      res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        signal: ctrl.signal,
      });
    } catch {
      throw new Error('无法连接更新服务器，请检查网络后重试');
    }
    if (res.status === 404) throw new Error('未找到发布版本，请检查 GitHub 仓库配置');
    if (res.status === 403) throw new Error('更新检查过于频繁，请稍后再试');
    if (!res.ok) throw new Error(`检查更新失败（HTTP ${res.status}）`);

    const data = (await res.json()) as GhRelease;
    const tag = (data.tag_name ?? '').trim();
    if (!tag) throw new Error('更新信息格式不正确');
    if (data.draft || data.prerelease) return null;

    const version = tag.replace(/^v/i, '');
    if (!isNewerVersion(version, APP_VERSION)) return null;

    const asset = pickApkAsset(Array.isArray(data.assets) ? data.assets : []);
    if (!asset?.browser_download_url) throw new Error('最新版本附件里没有找到 APK 安装包');

    const digest = asset.digest?.startsWith('sha256:') ? asset.digest.slice(7) : undefined;

    return {
      version,
      tag,
      name: data.name?.trim() || `保鉴 v${version}`,
      notes: parseNotes(data.body),
      publishedAt: data.published_at ?? '',
      apkUrl: buildOssApkUrl(version),
      fallbackApkUrl: asset.browser_download_url,
      apkSize: asset.size ?? 0,
      sha256: digest,
      htmlUrl: data.html_url ?? '',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

let activeDownloadId: number | null = null;
let downloadSeq = Math.floor(Date.now() / 1000);

/** 下载更新包到应用缓存目录（Rust 侧流式写盘 + SHA-256 校验，下载进度通过事件回传） */
export async function downloadUpdateApk(
  release: AppRelease,
  onProgress: (downloaded: number, total: number) => void,
): Promise<string> {
  if (!isTauri()) throw new Error('当前环境不支持应用内安装');

  // 先占好下载 id 再监听事件：用户刚点「立即更新」就点取消时，
  // cancelUpdateDownload 也能拿到正确 id，不会出现取消命令空发的竞态。
  downloadSeq += 1;
  const downloadId = downloadSeq;
  activeDownloadId = downloadId;
  let unlisten: (() => void) | null = null;

  try {
    const { listen } = await import('@tauri-apps/api/event');
    unlisten = await listen<UpdateProgressPayload>('update-progress', (e) => {
      // 旧下载的收尾进度不能污染新一次下载
      if (e.payload.id != null && e.payload.id !== downloadId) return;
      onProgress(e.payload.downloaded ?? 0, e.payload.total ?? 0);
    });

    const urls = [release.apkUrl, release.fallbackApkUrl]
      .filter((u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i);
    if (urls.length === 0) throw new Error('没有可用的安装包下载地址');

    const errors: string[] = [];
    for (let i = 0; i < urls.length; i += 1) {
      if (i > 0) onProgress(0, release.apkSize);
      try {
        return await tauriInvoke<string>('download_update', {
          url: urls[i],
          sha256: release.sha256 ?? null,
          id: downloadId,
        });
      } catch (e) {
        // 用户主动取消时立即结束，绝不切换下载源重试
        if (isCancelledError(e)) throw e;
        errors.push(i === 0 ? `首选下载源：${errText(e)}` : `备用下载源：${errText(e)}`);
      }
    }
    throw new Error(errors.join('；'));
  } finally {
    if (activeDownloadId === downloadId) activeDownloadId = null;
    unlisten?.();
  }
}

/** 中断正在进行的更新包下载（Rust 侧会中止请求并清理未完成的缓存文件） */
export async function cancelUpdateDownload(): Promise<void> {
  if (!isTauri()) return;
  const downloadId = activeDownloadId;
  if (downloadId == null) return;
  await tauriInvoke<void>('cancel_update_download', { id: downloadId });
}

/** 调起 Android 系统安装器；未授权「安装未知应用」时抛错 permission_required */
export async function installUpdateApk(path: string): Promise<void> {
  if (!isTauri()) throw new Error('当前环境不支持应用内安装');
  await tauriInvoke<void>('install_update_apk', { path });
}
