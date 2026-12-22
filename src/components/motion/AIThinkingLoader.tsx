// AIThinkingLoader —— 6 种「AI 正在处理」的像素 / 节点小动画（beUI AI Thinking Loaders 等价实现）。
// typing 打字点 / pixel 像素块 / wave 声波 / orbit 绕轨 / nodes 节点联网 / scan 扫描文本
// EXPORTS: AIThinkingLoader, ThinkingDots, type ThinkingVariant, type AIThinkingLoaderProps
import type { ReactElement } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export type ThinkingVariant = 'typing' | 'pixel' | 'wave' | 'orbit' | 'nodes' | 'scan';

export interface AIThinkingLoaderProps {
  variant?: ThinkingVariant;
  label?: string;
  className?: string;
}

function Typing() {
  return (
    <span className="flex items-center gap-1">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-primary"
          animate={{ y: [0, -4, 0], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut', delay: i * 0.14 }}
        />
      ))}
    </span>
  );
}

function Pixel() {
  const cells = Array.from({ length: 9 }, (_, i) => i);
  return (
    <span className="grid grid-cols-3 gap-[2px]">
      {cells.map((i) => {
        const r = Math.floor(i / 3);
        const c = i % 3;
        return (
          <motion.span
            key={i}
            className="size-[5px] rounded-[1px] bg-primary"
            animate={{ opacity: [0.15, 1, 0.15], scale: [0.75, 1, 0.75] }}
            transition={{
              duration: 1.15,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: ((r + c) % 3) * 0.16,
            }}
          />
        );
      })}
    </span>
  );
}

function Wave() {
  return (
    <span className="flex h-5 items-end gap-[3px]">
      {[0, 1, 2, 3].map((i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-primary"
          style={{ height: 18, transformOrigin: 'bottom' }}
          animate={{ scaleY: [0.3, 1, 0.3] }}
          transition={{ duration: 0.85, repeat: Infinity, ease: 'easeInOut', delay: i * 0.12 }}
        />
      ))}
    </span>
  );
}

function Orbit() {
  return (
    <span className="relative flex size-7 items-center justify-center">
      <motion.span
        className="absolute inset-0"
        animate={{ rotate: 360 }}
        transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
      >
        <span className="absolute left-1/2 top-0 size-[5px] -translate-x-1/2 rounded-full bg-primary" />
        <span className="absolute bottom-[2px] left-[3px] size-[4px] rounded-full bg-primary/60" />
        <span className="absolute bottom-[2px] right-[3px] size-[4px] rounded-full bg-primary/35" />
      </motion.span>
      <motion.span
        className="size-2 rounded-full bg-primary/80"
        animate={{ scale: [0.8, 1.15, 0.8], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
      />
    </span>
  );
}

function Nodes() {
  const pts: [number, number][] = [
    [7, 16],
    [20, 5],
    [33, 16],
  ];
  return (
    <svg width="40" height="22" viewBox="0 0 40 22" fill="none" aria-hidden className="text-primary">
      {[
        [pts[0], pts[1]],
        [pts[1], pts[2]],
        [pts[0], pts[2]],
      ].map(([a, b], i) => (
        <motion.line
          key={i}
          x1={a[0]}
          y1={a[1]}
          x2={b[0]}
          y2={b[1]}
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="2 2"
          animate={{ strokeOpacity: [0.15, 0.55, 0.15] }}
          transition={{ duration: 1.3, repeat: Infinity, delay: i * 0.2 }}
        />
      ))}
      {pts.map(([x, y], i) => (
        <motion.circle
          key={i}
          cx={x}
          cy={y}
          fill="currentColor"
          animate={{ r: [2.2, 3.2, 2.2], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut', delay: i * 0.22 }}
        />
      ))}
    </svg>
  );
}

function Scan() {
  return (
    <span className="relative block h-7 w-10 overflow-hidden rounded-md border border-primary/25 bg-primary/5 px-1.5 py-1.5">
      <span className="mb-1 block h-[2px] w-3/4 rounded-full bg-primary/20" />
      <span className="mb-1 block h-[2px] w-1/2 rounded-full bg-primary/20" />
      <span className="block h-[2px] w-2/3 rounded-full bg-primary/20" />
      <motion.span
        className="pointer-events-none absolute inset-x-0 top-0 h-2 bg-gradient-to-b from-primary/0 via-primary/60 to-primary/0"
        animate={{ y: [-4, 28, -4] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />
    </span>
  );
}

const VISUALS: Record<ThinkingVariant, () => ReactElement> = {
  typing: Typing,
  pixel: Pixel,
  wave: Wave,
  orbit: Orbit,
  nodes: Nodes,
  scan: Scan,
};

export function AIThinkingLoader({ variant = 'pixel', label, className }: AIThinkingLoaderProps) {
  const Visual = VISUALS[variant] ?? Typing;
  return (
    <span role="status" aria-live="polite" className={cn('inline-flex items-center gap-2', className)}>
      <Visual />
      {label ? <span className="text-[0.8125rem] text-ink-faint">{label}</span> : null}
    </span>
  );
}

/** 极简三点（聊天气泡里用） */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-ink-faint"
          animate={{ y: [0, -3, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut', delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}

export default AIThinkingLoader;