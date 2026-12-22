// 统计指标卡：收敛「小标题 + 大数字 + 环比」这一高频重复的卡片结构。
// 内置 CountUp 数字滚动；有 icon 时走横向紧凑布局，无 icon 时走纵向布局。
// 传 tip 时标题旁出现 ⓘ：把指标口径讲清楚（数字是算出来的，代理人有权知道在数什么）。
//
// 2026-10 视觉升级（参考专业后台 KPI 卡）：图标从「10% 色底圆角方块」升级为
// 「实色圆形 + 白色图标」，数字放大一档，环比行带箭头 + 11px。
// 调用方仍传 'text-info bg-info/10' 这类旧口径，组件内部换算成实色底，7 个使用页无需跟着改。
import type { LucideIcon } from 'lucide-react';

import { CountUp } from '@/components/ui/count-up';
import { Card, CardContent } from '@/components/ui/card';
import { InfoTip } from './TermHint';
import { cn } from '@/lib/utils';
import type { TermTip } from '@/domain/glossary';

/** 环比/补充说明：▲ 涨 / ▼ 跌（涨红跌绿遵循 A 股习惯时由调用方定 tone） */
export interface StatCardDelta {
  text: string;
  /** up=向好（▲ success）down=变差（▼ destructive）neutral=中性补充说明 */
  tone?: 'up' | 'down' | 'neutral';
}

export interface StatCardProps {
  label: string;
  /** 数值（非字符串），由 CountUp 负责滚动与格式化 */
  value: number;
  /** 数值格式化，如 intFmt / fmtYuanShort / pctFmt；入参已按 decimals 取整，无需再 Math.round */
  format?: (n: number) => string;
  /** 小数位（同时约束传给 format 的值），默认 0；百分比一类的卡传 1 */
  decimals?: number;
  icon?: LucideIcon;
  /** 图标容器配色，兼容旧口径 'text-info bg-info/10'；缺省用品牌色 */
  iconClassName?: string;
  /** 数字下方的环比/补充行，11px 徽章级字号 */
  delta?: StatCardDelta;
  /** 指标口径说明（点标题旁的 ⓘ）：这个数在数什么、该怎么用 */
  tip?: TermTip;
  /** md：紧凑（默认 text-lg）；lg：突出（text-xl）。刻意不再往上加：卡片一高，一屏就装不下了 */
  size?: 'md' | 'lg';
  className?: string;
}

const DELTA_TONE: Record<NonNullable<StatCardDelta['tone']>, string> = {
  up: 'text-success',
  down: 'text-destructive',
  neutral: 'text-muted-foreground',
};

/**
 * 旧口径（bg-x/10 + text-x）→ 参考图口径（实色底 + 白图标）。
 * 中性灰（bg-muted）保持原样：浅灰底上白图标不可读。
 */
function toSolidIcon(cls?: string): string {
  if (!cls) return 'bg-primary text-primary-foreground';
  if (cls.includes('bg-muted')) return cls;
  return cls.replace(/\bbg-([a-z0-9-]+)\/\d+\b/g, 'bg-$1').replace(/\btext-[a-z0-9-]+\b/g, 'text-white');
}

export function StatCard({
  label,
  value,
  format,
  decimals,
  icon: Icon,
  iconClassName,
  delta,
  tip,
  size = 'md',
  className,
}: StatCardProps) {
  const big = size === 'lg';
  const tone = delta?.tone ?? 'neutral';
  return (
    <Card glass className={cn('h-full transition-[box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[var(--shadow-panel)]', className)}>
      <CardContent className={cn(big ? 'p-4' : 'p-3', Icon && 'flex items-center gap-3')}>
        {Icon ? (
          <div
            className={cn(
              // size-9 = h-9 基线（全站控件统一高度）；圆形实色底 + 白图标，卡片齐平不抢戏
              'flex size-9 shrink-0 items-center justify-center rounded-full',
              toSolidIcon(iconClassName),
            )}
            aria-hidden
          >
            <Icon className="size-[18px]" />
          </div>
        ) : null}
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-[0.8125rem] text-muted-foreground">
            <span className="truncate">{label}</span>
            {tip ? <InfoTip tip={tip} /> : null}
          </div>
          <CountUp
            value={value}
            format={format}
            decimals={decimals}
            className={cn(
              'actuarial-num block truncate font-semibold leading-tight',
              big ? 'mt-0.5 text-xl' : 'text-lg',
              !Icon && 'mt-1',
            )}
          />
          {delta ? (
            <div className={cn('mt-1 flex items-center gap-0.5 truncate text-[0.8125rem] leading-none', DELTA_TONE[tone])}>
              {tone === 'up' ? <span aria-hidden>▲</span> : tone === 'down' ? <span aria-hidden>▼</span> : null}
              <span className="truncate">{delta.text}</span>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export default StatCard;
