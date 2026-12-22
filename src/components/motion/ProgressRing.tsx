// ProgressRing —— 环形进度（beUI KPI / 进度环等价实现）：圆环描边弹簧填充 + 中心百分比数字滚动。
// 用于告知清单核对进度、评估完成度等「部分/总量」场景。
// EXPORTS: ProgressRing, type ProgressRingProps
import { useEffect } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { cn } from '@/lib/utils';
import { SPRING_SOFT } from './presets';

export interface ProgressRingProps {
  value: number;
  total: number;
  size?: number;
  stroke?: number;
  tone?: 'primary' | 'success' | 'warning';
  showText?: boolean;
  className?: string;
  ariaLabel?: string;
}

const TONE: Record<NonNullable<ProgressRingProps['tone']>, string> = {
  primary: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
};

export function ProgressRing({
  value,
  total,
  size = 52,
  stroke = 5,
  tone = 'primary',
  showText = true,
  className,
  ariaLabel,
}: ProgressRingProps) {
  const pct = total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  const mv = useMotionValue(0);
  const sp = useSpring(mv, { stiffness: 140, damping: 22, mass: 0.7 });
  const text = useTransform(sp, (v) => `${Math.round(v)}%`);
  useEffect(() => {
    mv.set(pct);
  }, [pct, mv]);

  return (
    <span
      role="img"
      aria-label={ariaLabel ?? `完成 ${Math.round(pct)}%`}
      className={cn('relative inline-flex shrink-0 items-center justify-center', TONE[tone], className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="opacity-15" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={SPRING_SOFT}
        />
      </svg>
      {showText && (
        <motion.span
          className="absolute inset-0 flex items-center justify-center text-ink tabular-nums"
          style={{ fontSize: Math.max(10, Math.round(size * 0.24)) }}
        >
          {text}
        </motion.span>
      )}
    </span>
  );
}

export default ProgressRing;