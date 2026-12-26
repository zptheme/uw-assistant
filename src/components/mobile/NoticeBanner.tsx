// 应用内顶部横幅：系统通知权限被拒 / Web 端时，到期提醒以横幅形式展示，点按直达案例或提醒面板。
// 监听 notify.ts 派发的 uw:notice-banner 事件。
// EXPORTS: NoticeBanner
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { BellRing, X } from 'lucide-react';
import { haptic } from '@/lib/haptics';
import { openNotifications } from './MobileOverlays';

interface BannerData {
  count: number;
  title: string;
  body: string;
  followupId: string;
  caseId: string;
}

export function NoticeBanner() {
  const navigate = useNavigate();
  const [banner, setBanner] = useState<BannerData | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onBanner = (e: Event) => {
      const detail = (e as CustomEvent<BannerData>).detail;
      if (!detail?.title) return;
      setBanner(detail);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setBanner(null), 6000);
    };
    window.addEventListener('uw:notice-banner', onBanner as EventListener);
    return () => {
      window.removeEventListener('uw:notice-banner', onBanner as EventListener);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const open = () => {
    haptic();
    const target = banner;
    setBanner(null);
    if (!target) return;
    if (target.count === 1 && target.caseId) navigate(`/cases/${target.caseId}`);
    else openNotifications();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[95] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+10px)] lg:hidden">
      <AnimatePresence>
        {banner ? (
          <motion.div
            key="notice-banner"
            initial={{ opacity: 0, y: -24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -18, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="pointer-events-auto flex w-full max-w-[520px] items-center gap-3 rounded-[20px] border border-card-border bg-card/95 px-3.5 py-3 shadow-[var(--shadow-panel)] backdrop-blur-xl"
            role="status"
            aria-live="polite"
          >
            <button type="button" onClick={open} className="flex min-w-0 flex-1 items-center gap-3 text-left active:scale-[0.99]">
              <span className="tile-ico is-sm t-amber shrink-0">
                <BellRing className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-bold text-ink">{banner.title}</span>
                <span className="mt-0.5 block truncate text-[11.5px] text-ink-soft">{banner.body}</span>
              </span>
            </button>
            <button
              type="button"
              aria-label="关闭提醒横幅"
              onClick={() => setBanner(null)}
              className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-ink-faint active:scale-90"
            >
              <X className="size-4" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default NoticeBanner;