// 三格数据带：把「案例 / 已评估 / 本月」这类关键数字压成一条，不抢渐变头的视觉。
// EXPORTS: StatStrip
import { CountUp } from '@/components/ui/count-up';
import { cn } from '@/lib/utils';

export interface StatItem {
  label: string;
  value: number;
}

export function StatStrip({ items, className }: { items: StatItem[]; className?: string }) {
  return (
    <div
      className={cn(
        'grid grid-cols-3 overflow-hidden rounded-2xl border border-card-border bg-card shadow-[var(--shadow-card)]',
        className,
      )}
    >
      {items.map((it, i) => (
        <div key={it.label} className={cn('px-2 py-3 text-center', i > 0 && 'border-l border-border/70')}>
          <CountUp value={it.value} className="actuarial-num block text-lg font-semibold leading-none text-ink" />
          <p className="mt-1.5 truncate text-[0.8125rem] leading-none text-ink-soft">{it.label}</p>
        </div>
      ))}
    </div>
  );
}

export default StatStrip;
