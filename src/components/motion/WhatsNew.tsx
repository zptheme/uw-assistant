// What's New —— 版本更新预告（beUI What's New 等价实现）。
// 有新版本且未读时，右下角（移动端浮在底栏上方）浮出一枚小胶囊；点开逐条翻页看更新点，
// 「开始使用」或关闭即记入 SQLite 偏好（ui:whatsnew.seen），同一版本只提示一次。
// EXPORTS: WhatsNew
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { RELEASES } from '@/lib/releases';
import { usePref } from '@/lib/prefs';
import { haptic } from '@/lib/haptics';
import { useAppStore } from '@/stores/app-store';
import { cn } from '@/lib/utils';
import { AnimatedModal } from './AnimatedModal';
import { EASE_OUT, SPRING } from './presets';

export function WhatsNew({ className }: { className?: string }) {
  const ready = useAppStore((s) => s.ready);
  const latest = RELEASES[0];
  const [seen, setSeen] = usePref<string>('whatsnew.seen', '');
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);

  if (!ready || !latest || seen === latest.version) return null;

  const items = latest.items.length ? latest.items : ['体验优化与问题修复'];
  const markSeen = () => setSeen(latest.version);

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING}
        className={cn(
          'fixed right-3 z-40 lg:right-6',
          'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6',
          className,
        )}
      >
        <motion.button
          type="button"
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          onClick={() => {
            haptic();
            setPage(0);
            setOpen(true);
          }}
          className="relative flex items-center gap-1.5 rounded-full bg-ink px-3 py-2 text-[0.75rem] font-semibold text-white shadow-[var(--shadow-panel)] active:scale-95"
        >
          <Sparkles className="size-3.5 text-warning" />
          v{latest.version} 新功能
          <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-warning">
            <span className="absolute inset-0 animate-ping rounded-full bg-warning" />
          </span>
        </motion.button>
      </motion.div>

      <AnimatedModal
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) markSeen();
        }}
        size="sm"
        title={
          <span className="flex items-center gap-1.5">
            <Sparkles className="size-4 text-primary" /> 新版本 v{latest.version}
          </span>
        }
        description={`${latest.date} · 共 ${items.length} 项更新`}
      >
        <div className="min-h-[104px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-primary">
                {page + 1} / {items.length}
              </span>
              <p className="mt-2 text-[0.9375rem] font-semibold leading-relaxed text-ink">{items[page]}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-3 flex items-center gap-1.5">
          {items.map((_, i) => (
            <span
              key={i}
              className={cn(
                'h-1.5 rounded-full transition-all duration-300',
                i === page ? 'w-5 bg-primary' : 'w-1.5 bg-border',
              )}
            />
          ))}
        </div>

        <div className="mt-4 flex gap-2">
          {page > 0 && (
            <button
              type="button"
              onClick={() => {
                haptic();
                setPage((p) => p - 1);
              }}
              className="h-10 flex-1 rounded-xl border border-card-border bg-background text-[0.8125rem] font-semibold text-ink-soft active:scale-[0.98]"
            >
              上一条
            </button>
          )}
          {page < items.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                haptic();
                setPage((p) => p + 1);
              }}
              className="h-10 flex-1 rounded-xl bg-primary text-[0.8125rem] font-semibold text-primary-foreground active:scale-[0.98]"
            >
              下一条
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                haptic();
                markSeen();
                setOpen(false);
              }}
              className="h-10 flex-1 rounded-xl bg-primary text-[0.8125rem] font-semibold text-primary-foreground active:scale-[0.98]"
            >
              开始使用
            </button>
          )}
        </div>
      </AnimatedModal>
    </>
  );
}

export default WhatsNew;