// 列表 / 设置行的 40px 渐变图标底。色调走语义档（blue/violet/green/amber/rose），
// 深浅色主题各自维护，避免在页面里散写颜色。
// EXPORTS: IconTile, type IconTone
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type IconTone = 'blue' | 'violet' | 'green' | 'amber' | 'rose';

const TONE_CLASS: Record<IconTone, string> = {
  blue: 't-blue',
  violet: 't-violet',
  green: 't-green',
  amber: 't-amber',
  rose: 't-rose',
};

export function IconTile({
  icon: Icon,
  tone = 'blue',
  className,
}: {
  icon: LucideIcon;
  tone?: IconTone;
  className?: string;
}) {
  return (
    <span className={cn('icon-tile', TONE_CLASS[tone], className)} aria-hidden>
      <Icon className="size-[19px]" />
    </span>
  );
}

export default IconTile;
