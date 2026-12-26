// 升级弹窗（保鉴 2.0 底部弹层 / 居中卡片）：展示版本、更新说明、下载进度与授权引导。
// 通过 portal 挂到 body，避免被页面层 overflow / transform 裁切。
// EXPORTS: UpdateDialog
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { AlertCircle, CheckCircle2, Download, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useOverlayBack } from '@/lib/overlayStack';
import { BrandMark } from './BrandMark';
import { useUpdateStore } from '@/stores/update-store';
import { APP_VERSION } from '@/lib/brand';
import { EASE_OUT } from '@/lib/motion';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';

function fmtSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fmtDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function UpdateDialog() {
  const open = useUpdateStore((s) => s.open);
  const phase = useUpdateStore((s) => s.phase);
  const release = useUpdateStore((s) => s.release);
  const progress = useUpdateStore((s) => s.progress);
  const downloaded = useUpdateStore((s) => s.downloaded);
  const total = useUpdateStore((s) => s.total);
  const error = useUpdateStore((s) => s.error);
  const startUpdate = useUpdateStore((s) => s.startUpdate);
  const cancelDownload = useUpdateStore((s) => s.cancelDownload);
  const retryInstall = useUpdateStore((s) => s.retryInstall);
  const dismiss = useUpdateStore((s) => s.dismiss);
  const [mounted, setMounted] = useState(false);
  const dragControls = useDragControls();
  const cardRef = useRef<HTMLDivElement>(null);
  const busy = phase === 'downloading' || phase === 'installing';
  useOverlayBack(open && !!release, dismiss, { block: busy });

  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  const pct = progress >= 0 ? Math.round(progress * 100) : null;
  const sizeText = fmtSize(total || release?.apkSize || 0);
  const dateText = fmtDate(release?.publishedAt ?? '');

  return createPortal(
    <AnimatePresence>
      {open && release ? (
        <motion.div
          key="update-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[400] flex items-end justify-center bg-[hsl(240_30%_10%/0.45)] px-3 pb-0 backdrop-blur-[2px] sm:items-center sm:pb-6"
          onClick={(e) => { if (e.target === e.currentTarget && !busy) dismiss(); }}
        >
          <motion.div
            ref={cardRef}
            key="update-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-title"
            initial={{ opacity: 0, y: 44, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.98 }}
            transition={{ duration: 0.3, ease: EASE_OUT }}
            drag={busy ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (!busy && shouldDismissSwipe(info, cardRef.current)) dismiss();
            }}
            className="relative flex max-h-[calc(100vh-0.5rem)] w-full max-w-[400px] flex-col overflow-hidden rounded-t-[28px] border border-card-border bg-card px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:max-h-[calc(100vh-3rem)] sm:rounded-[28px] sm:pb-5"
          >
            <div
              className="mx-auto mb-2 flex h-8 w-full shrink-0 touch-none items-center justify-center sm:hidden"
              aria-hidden
              onPointerDown={(e) => startSwipeDown(e, cardRef.current, dragControls, { enabled: !busy })}
            >
              <div className="h-1 w-10 rounded-full bg-border" />
            </div>

            {!busy && (
              <button
                type="button"
                aria-label="关闭"
                onClick={dismiss}
                className="absolute right-3.5 top-3.5 flex size-8 items-center justify-center rounded-full bg-muted text-ink-faint transition-transform active:scale-90"
              >
                <X className="size-4" />
              </button>
            )}

            <div className="flex shrink-0 items-center gap-3 pr-9">
              <BrandMark size={46} glow />
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold tracking-wide text-primary">发现新版本</p>
                <h2 id="update-title" className="mt-0.5 truncate text-[19px] font-extrabold tracking-tight text-ink">
                  v{release.version}
                </h2>
              </div>
            </div>

            <div className="mt-3 flex shrink-0 flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-ink-faint">当前 v{APP_VERSION}</span>
              <span className="text-ink-faint">→</span>
              <span className="rounded-full bg-primary-soft px-2.5 py-1 font-semibold text-primary">新版本 v{release.version}</span>
              {sizeText ? <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-ink-faint">{sizeText}</span> : null}
              {dateText ? <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-ink-faint">{dateText}</span> : null}
            </div>

            {release.notes.length > 0 ? (
              <div className="no-scrollbar mt-3.5 min-h-0 max-h-[28vh] shrink overflow-y-auto rounded-2xl border border-border/70 bg-background px-3.5 py-3">
                <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold text-ink">
                  <Sparkles className="size-3.5 text-primary" /> 更新内容
                </p>
                <ul className="space-y-1.5">
                  {release.notes.map((note, i) => (
                    <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-soft">
                      <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary" />
                      <span className="min-w-0 break-words">{note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-3.5 shrink-0 rounded-2xl border border-border/70 bg-background px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-soft">
                优化体验并修复已知问题，建议更新到最新版本。
              </p>
            )}

            {busy ? (
              <div className="mt-4 shrink-0">
                <div className="rounded-2xl bg-primary-soft/70 px-3.5 py-3">
                  <div className="flex items-center justify-between text-[12px] font-semibold text-primary">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="size-3.5 animate-spin" />
                      {phase === 'installing'
                        ? '正在校验安装包并调起系统安装…'
                        : '正在应用内下载安装包…'}
                    </span>
                    {phase === 'downloading' && pct !== null ? <span>{pct}%</span> : null}
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-card">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: 'var(--primary-grad)' }}
                      animate={{ width: phase === 'installing' ? '100%' : `${pct ?? 8}%` }}
                      transition={{ duration: 0.25, ease: EASE_OUT }}
                    />
                  </div>
                  {phase === 'downloading' && pct === null ? (
                    <p className="mt-1.5 text-[11px] text-ink-faint">正在连接下载源，请稍候</p>
                  ) : null}
                  {phase === 'downloading' && downloaded > 0 ? (
                    <p className="mt-1.5 text-[11px] text-ink-faint">
                      已下载 {fmtSize(downloaded)}{sizeText ? ` / ${sizeText}` : ''}
                    </p>
                  ) : null}
                </div>
                {phase === 'downloading' ? (
                  <button
                    type="button"
                    onClick={() => void cancelDownload()}
                    className="mt-2.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-background text-[13px] font-semibold text-ink-soft active:scale-[0.98]"
                  >
                    <X className="size-4" /> 取消下载
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                {error ? (
                  <div className="mt-3.5 flex shrink-0 items-start gap-2 rounded-2xl bg-warning-soft px-3.5 py-3 text-[12px] leading-relaxed text-warning">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                ) : null}

                {phase === 'permission' ? (
                  <div className="mt-4 grid shrink-0 grid-cols-[1fr_1.5fr] gap-2.5">
                    <button
                      type="button"
                      onClick={dismiss}
                      className="h-12 rounded-full border border-border bg-background text-[13.5px] font-semibold text-ink-soft active:scale-[0.98]"
                    >
                      稍后再说
                    </button>
                    <button
                      type="button"
                      onClick={() => void retryInstall()}
                      className="cta-grad flex h-12 items-center justify-center gap-1.5 rounded-full text-[14px] font-bold active:scale-[0.98]"
                    >
                      <ShieldCheck className="size-4" /> 我已授权，继续安装
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 grid shrink-0 grid-cols-[1fr_1.6fr] gap-2.5">
                    <button
                      type="button"
                      onClick={dismiss}
                      className="h-12 rounded-full border border-border bg-background text-[13.5px] font-semibold text-ink-soft active:scale-[0.98]"
                    >
                      稍后再说
                    </button>
                    <button
                      type="button"
                      onClick={() => void startUpdate()}
                      className="cta-grad flex h-12 items-center justify-center gap-1.5 rounded-full text-[14px] font-bold active:scale-[0.98]"
                    >
                      {phase === 'error' ? <CheckCircle2 className="size-4" /> : <Download className="size-4" />}
                      {phase === 'error' ? '重新更新' : '立即更新'}
                    </button>
                  </div>
                )}

                <p className="mt-3 shrink-0 text-center text-[11px] leading-relaxed text-ink-faint">
                  应用内下载并调起系统安装，覆盖安装不会影响本机案例数据
                </p>
              </>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}