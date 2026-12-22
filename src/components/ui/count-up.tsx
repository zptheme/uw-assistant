// 数字滚动（count-up）：数值变化时用 rAF 从当前值平滑滚动到新值
// EXPORTS: CountUp
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface CountUpProps {
  /** 目标数值 */
  value: number;
  /** 动画时长（毫秒），默认 900 */
  duration?: number;
  /** 保留的小数位，默认 0。⚠️ 同时约束 format：format 收到的就是「按 decimals 取整后的展示值」，
   *  不会是 45.678909… 这种原始浮点（否则动画期间渲染出长串小数、宽度逐帧剧变导致整卡闪烁）。
   *  需要显示 1 位小数（如百分比）时，调用方传 decimals={1}。 */
  decimals?: number;
  /** 自定义格式化（如把元换算成"万/亿"）；入参已按 decimals 取整，无需再 Math.round */
  format?: (n: number) => string;
  className?: string;
}

/** 缓动：easeOutCubic —— 起步快、收尾稳，读数字时不会一直跳 */
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function CountUp({
  value,
  duration = 900,
  decimals = 0,
  format,
  className,
}: CountUpProps) {
  const [display, setDisplay] = useState(0);
  // 记录上一次的终值，作为下一次动画的起点（避免每次都从 0 开始）
  const fromRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    // 尊重系统的"减少动态效果"设置
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const target = Number.isFinite(value) ? value : 0;
    if (reduceMotion || duration <= 0) {
      setDisplay(target);
      fromRef.current = target;
      return;
    }

    const from = fromRef.current;
    if (from === target) {
      setDisplay(target);
      return;
    }

    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const current = from + (target - from) * easeOutCubic(t);
      setDisplay(current);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [value, duration]);

  // 先按 decimals 取整再交给 format / toFixed：动画中途每帧都是干净的展示值，
  // 不会出现 45.678909… 长串（宽度逐帧剧变 → 卡片布局抖动闪烁）
  const quantized = Number(display.toFixed(decimals));
  const text = format ? format(quantized) : quantized.toFixed(decimals);

  return <span className={cn('tabular-nums', className)}>{text}</span>;
}

export default CountUp;
