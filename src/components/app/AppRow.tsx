// 行式入口：图标底 + 标题/说明 + 右侧动作。工作台工具区与设置页共用同一条骨架。
// EXPORTS: AppRow
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IconTile, type IconTone } from './IconTile';

export interface AppRowProps {
  icon: LucideIcon;
  tone?: IconTone;
  title: ReactNode;
  desc?: ReactNode;
  /** 右侧文字徽标（如「进入」「N 条」） */
  badge?: string;
  /** 右侧自定义节点，优先于 badge */
  trailing?: ReactNode;
  onClick?: () => void;
  className?: string;
}

export function AppRow({ icon, tone, title, desc, badge, trailing, onClick, className }: AppRowProps) {
  const content = (
    <>
      <IconTile icon={icon} tone={tone} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.875rem] font-semibold leading-tight text-ink">{title}</span>
        {desc ? <span className="mt-1 block truncate text-[0.75rem] leading-tight text-ink-faint">{desc}</span> : null}
      </span>
      {trailing ?? (badge ? (
        <span className="shrink-0 rounded-[10px] border border-primary/25 bg-primary/10 px-2.5 py-1.5 text-[0.8125rem] font-semibold leading-none text-primary">
          {badge}
        </span>
      ) : (
        <ChevronRight className="size-4 shrink-0 text-ink-faint" />
      ))}
    </>
  );

  const base = cn(
    'flex w-full items-center gap-3 rounded-2xl border border-card-border bg-card px-3.5 py-3 text-left',
    'transition-[transform,box-shadow] duration-200',
    onClick && 'active:scale-[0.99] hover:shadow-[var(--shadow-card)]',
    className,
  );

  if (!onClick) return <div className={base}>{content}</div>;

  return (
    <button type="button" onClick={onClick} className={base}>
      {content}
    </button>
  );
}

export default AppRow;
