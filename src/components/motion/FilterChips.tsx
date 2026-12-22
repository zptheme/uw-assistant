// FilterChips —— 筛选胶囊（参考 beUI 的滑动高亮）。
// 选中底色用 layoutId 在胶囊之间弹簧滑动；胶囊自动换行，任何屏宽都不会溢出屏幕或被裁切。
// EXPORTS: FilterChips, type FilterChipItem, type FilterChipsProps
import * as React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { SPRING } from './presets';

export interface FilterChipItem {
  value: string;
  label: string;
  count?: number;
}

export interface FilterChipsProps {
  items: FilterChipItem[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
}

export function FilterChips({ items, value, onChange, ariaLabel, className }: FilterChipsProps) {
  const hlId = React.useId();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('flex flex-wrap gap-2', className)}
    >
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={cn(
              'relative flex h-8 shrink-0 items-center gap-1 rounded-full px-3.5 text-[0.75rem] leading-none transition-colors duration-150 active:scale-[0.96]',
              active ? 'font-semibold text-primary-foreground' : 'border border-border bg-card text-ink-soft shadow-[0_2px_8px_hsl(240_40%_40%/0.05)]',
            )}
          >
            {active && (
              <motion.span
                layoutId={hlId}
                transition={SPRING}
                className="absolute inset-0 rounded-full bg-[image:var(--primary-grad)] shadow-[0_4px_12px_hsl(234_100%_68%/0.30)]"
              />
            )}
            <span className="relative">{it.label}</span>
            {typeof it.count === 'number' && (
              <span
                className={cn(
                  'actuarial-num relative text-[0.6875rem]',
                  active ? 'text-primary-foreground/80' : 'text-ink-faint',
                )}
              >
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default FilterChips;