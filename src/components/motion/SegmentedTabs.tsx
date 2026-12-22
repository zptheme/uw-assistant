// SegmentedTabs —— 分段切换：每个分段自带选中胶囊高亮（淡入 + 轻微缩放），
// 不依赖跨节点 layout 测量，因此在底部面板展开、列表高度变化或计数增减时也不会错位。
// 纯展示型分段控件（内容由调用方按 value 渲染），支持图标与计数徽标。
// EXPORTS: SegmentedTabs, type SegmentItem, type SegmentedTabsProps
import * as React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { EASE_OUT } from './presets';

export interface SegmentItem {
  value: string;
  label: string;
  count?: number;
  /** 可选前置图标（如 lucide 图标元素） */
  icon?: React.ReactNode;
}

export interface SegmentedTabsProps {
  items: SegmentItem[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  ariaLabel?: string;
}

export function SegmentedTabs({ items, value, onChange, className, ariaLabel }: SegmentedTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('flex items-center gap-1 rounded-full bg-panel-2 p-1', className)}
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
              'relative flex h-8 min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden rounded-full px-2 text-[0.8125rem] transition-colors active:scale-[0.98]',
              active ? 'font-semibold text-ink' : 'text-ink-soft',
            )}
          >
            {active && (
              <motion.span
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
                className="pointer-events-none absolute inset-0 rounded-full bg-card shadow-[0_2px_8px_hsl(240_40%_40%/0.10)]"
                aria-hidden
              />
            )}
            {it.icon && <span className="relative flex shrink-0 items-center [&_svg]:size-3.5">{it.icon}</span>}
            <span className="relative truncate">{it.label}</span>
            {typeof it.count === 'number' && it.count > 0 && (
              <span
                className={cn(
                  'relative rounded-full px-1.5 text-[0.625rem] font-semibold leading-[1.35]',
                  active ? 'bg-primary/12 text-primary' : 'bg-muted text-ink-faint',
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

export default SegmentedTabs;