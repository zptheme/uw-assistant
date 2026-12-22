// AnimatedEmpty —— 带呼吸/旋转动效的空状态（beUI Empty States 等价实现）。
// 图标轻轻上浮、外圈脉冲扩散、虚线圈缓慢自转；没有数据时也显得「活的」。
// EXPORTS: AnimatedEmpty, type AnimatedEmptyProps
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { EASE_OUT } from './presets';

export interface AnimatedEmptyProps {
  icon?: ReactNode;
  title: string;
  desc?: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function AnimatedEmpty({ icon, title, desc, action, compact, className }: AnimatedEmptyProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
      className={cn(
        'flex flex-col items-center justify-center px-6 text-center',
        compact ? 'py-5' : 'py-9',
        className,
      )}
    >
      <div className={cn('relative flex items-center justify-center', compact ? 'size-16' : 'size-20')}>
        <motion.span
          className="absolute inset-0 rounded-full border border-primary/20"
          animate={{ scale: [1, 1.32, 1], opacity: [0.7, 0, 0.7] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }}
        />
        <motion.span
          className="absolute inset-2 rounded-full border border-dashed border-primary/25"
          animate={{ rotate: 360 }}
          transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
        />
        <span className="absolute inset-3 rounded-full bg-primary/8" aria-hidden />
        <motion.span
          className="relative z-10 flex size-9 items-center justify-center text-primary [&_svg]:size-7"
          animate={{ y: [0, -5, 0], rotate: [0, -4, 4, 0] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        >
          {icon}
        </motion.span>
      </div>
      <p className={cn('font-semibold text-ink', compact ? 'mt-2 text-[0.8125rem]' : 'mt-3 text-[0.875rem]')}>{title}</p>
      {desc ? (
        <p className="mt-1 max-w-[260px] text-[0.75rem] leading-relaxed text-ink-faint">{desc}</p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </motion.div>
  );
}

export default AnimatedEmpty;