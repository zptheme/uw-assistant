// AnnouncementBanner —— 公告条 4 变体（beUI Announcement Banners 等价实现）：
// marquee 渐变跑马灯 / launch 上市时刻 / ribbon 角标缎带 / stack 多层堆叠。
// EXPORTS: AnnouncementBanner, type AnnouncementBannerProps, type BannerVariant
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export type BannerVariant = 'marquee' | 'launch' | 'ribbon' | 'stack';

export interface AnnouncementBannerProps {
  variant?: BannerVariant;
  items: string[];
  icon?: ReactNode;
  title?: string;
  /** ribbon 变体角标文字，默认「NEW」 */
  ribbonText?: string;
  action?: ReactNode;
  className?: string;
}

export function AnnouncementBanner({
  variant = 'marquee',
  items,
  icon,
  title,
  ribbonText = 'NEW',
  action,
  className,
}: AnnouncementBannerProps) {
  const list = items.filter(Boolean);

  if (variant === 'launch') {
    return (
      <div
        className={cn(
          'relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/12 via-primary/5 to-transparent p-4',
          className,
        )}
      >
        {/* 扫光：一道斜向高光周期性掠过 */}
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-y-6 w-16 rotate-12 bg-white/25 blur-md"
          initial={{ left: '-20%' }}
          animate={{ left: ['-20%', '120%'] }}
          transition={{ duration: 2.8, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
        />
        <span className="relative inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[0.625rem] font-semibold tracking-wide text-primary-foreground">
          {icon} {ribbonText}
        </span>
        {title ? <p className="relative mt-2 text-[0.9375rem] font-semibold leading-snug text-ink">{title}</p> : null}
        {list[0] ? <p className="relative mt-1 text-[0.75rem] leading-relaxed text-ink-soft">{list[0]}</p> : null}
        {action ? <div className="relative mt-2.5">{action}</div> : null}
      </div>
    );
  }

  if (variant === 'ribbon') {
    return (
      <div className={cn('relative overflow-hidden rounded-2xl border border-card-border bg-card p-3.5 pr-14', className)}>
        <motion.span
          className="absolute right-[-32px] top-[12px] w-[112px] rotate-45 bg-primary py-0.5 text-center text-[0.625rem] font-semibold tracking-wide text-primary-foreground shadow-sm"
          animate={{ opacity: [0.82, 1, 0.82] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          {ribbonText}
        </motion.span>
        <div className="flex items-start gap-2">
          {icon ? <span className="mt-0.5 shrink-0 text-primary">{icon}</span> : null}
          <div className="min-w-0 flex-1">
            {title ? <p className="text-[0.8125rem] font-semibold text-ink">{title}</p> : null}
            {list.map((t) => (
              <p key={t} className="mt-0.5 text-[0.75rem] leading-relaxed text-ink-soft">{t}</p>
            ))}
          </div>
        </div>
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    );
  }

  if (variant === 'stack') {
    return (
      <div className={cn('relative pt-2', className)}>
        <span aria-hidden className="absolute inset-x-4 top-0 h-full rounded-2xl border border-card-border bg-card/55" />
        <span aria-hidden className="absolute inset-x-2 top-1 h-full rounded-2xl border border-card-border bg-card/80" />
        <div className="relative flex items-center gap-2 rounded-2xl border border-card-border bg-card px-3 py-2.5 shadow-[var(--shadow-card)]">
          {icon ? <span className="shrink-0 text-primary">{icon}</span> : null}
          <div className="min-w-0 flex-1">
            {title ? <p className="truncate text-[0.8125rem] font-semibold text-ink">{title}</p> : null}
            {list[0] ? <p className="truncate text-[0.75rem] text-ink-soft">{list[0]}</p> : null}
          </div>
          {action}
        </div>
      </div>
    );
  }

  // marquee：渐变跑马灯（首尾相接循环）
  return (
    <div
      className={cn(
        'flex items-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-primary to-primary/80 px-3 py-2 text-primary-foreground',
        className,
      )}
    >
      {(icon || title) && (
        <span className="flex shrink-0 items-center gap-1 text-[0.75rem] font-semibold">
          {icon}
          {title}
        </span>
      )}
      <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
        <motion.div
          className="flex w-max"
          animate={{ x: ['0%', '-50%'] }}
          transition={{ duration: Math.max(14, list.join('').length * 0.35), repeat: Infinity, ease: 'linear' }}
        >
          {[0, 1].map((k) => (
            <div key={k} className="flex shrink-0">
              {(list.length ? list : ['']).map((t, i) => (
                <span key={`${k}-${i}`} className="whitespace-nowrap px-4 text-[0.75rem] opacity-95">
                  {t}
                </span>
              ))}
            </div>
          ))}
        </motion.div>
      </div>
      {action ? <span className="shrink-0">{action}</span> : null}
    </div>
  );
}

export default AnnouncementBanner;