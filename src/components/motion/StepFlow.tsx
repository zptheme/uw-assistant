// StepFlow —— 分步表单的方向过渡（保鉴 2.0 版）。
// · StepFlow：步骤内容按前进/后退方向横向滑入滑出，外层用 layout 自动做高度形变；
// · StepIndicator：圆点数字 + 连接线步骤条，选中高亮用 layoutId 在步骤间滑动；
// · StepSuccess：完成态（描边打勾 + 弹性放大）。
// EXPORTS: StepFlow, StepIndicator, StepSuccess, type StepFlowProps, type StepIndicatorProps, type StepSuccessProps
import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { EASE_OUT, SPRING, SPRING_SOFT } from './presets';

export interface StepFlowProps {
  step: number;
  children: React.ReactNode;
  className?: string;
}

export function StepFlow({ step, children, className }: StepFlowProps) {
  const prev = React.useRef(step);
  const dir = step >= prev.current ? 1 : -1;
  React.useEffect(() => {
    prev.current = step;
  }, [step]);

  return (
    <motion.div layout transition={SPRING_SOFT} className={cn('relative', className)}>
      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div
          key={step}
          custom={dir}
          initial={{ opacity: 0, x: dir * 26 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: dir * -26 }}
          transition={{ duration: 0.24, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

export interface StepIndicatorProps {
  steps: string[];
  current: number;
  onSelect?: (index: number) => void;
  className?: string;
}

export function StepIndicator({ steps, current, onSelect, className }: StepIndicatorProps) {
  const hlId = React.useId();
  return (
    <div className={cn('flex items-center gap-1', className)}>
      {steps.map((s, i) => (
        <React.Fragment key={s}>
          {i > 0 && (
            <span
              aria-hidden
              className={cn('h-[2px] w-2.5 shrink-0 rounded-full transition-colors', i <= current ? 'bg-primary' : 'bg-border')}
            />
          )}
          <button
            type="button"
            aria-current={i === current ? 'step' : undefined}
            onClick={() => onSelect?.(i)}
            className={cn(
              'relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-1 py-1.5 text-[12.5px] leading-none transition-colors',
              i === current ? 'font-bold text-primary' : i < current ? 'font-medium text-success' : 'text-ink-faint',
            )}
          >
            {i === current && (
              <motion.span
                layoutId={hlId}
                transition={SPRING}
                className="absolute inset-0 rounded-full bg-primary-soft"
              />
            )}
            <span
              className={cn(
                'relative flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                i === current
                  ? 'bg-[image:var(--primary-grad)] text-primary-foreground shadow-[0_3px_8px_hsl(234_100%_68%/0.34)]'
                  : i < current
                    ? 'bg-success-soft text-success'
                    : 'bg-muted text-ink-faint',
              )}
            >
              {i < current ? '✓' : i + 1}
            </span>
            <span className="relative truncate">{s}</span>
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}

export interface StepSuccessProps {
  title: string;
  desc?: string;
  action?: React.ReactNode;
  className?: string;
}

export function StepSuccess({ title, desc, action, className }: StepSuccessProps) {
  return (
    <div className={cn('flex flex-col items-center py-8 text-center', className)}>
      <motion.span
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={SPRING}
        className="flex size-16 items-center justify-center rounded-full bg-success-soft text-success"
      >
        <svg viewBox="0 0 24 24" fill="none" className="size-8" aria-hidden>
          <motion.path
            d="M5 12.5l4.2 4.2L19 7"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.4, ease: EASE_OUT, delay: 0.12 }}
          />
        </svg>
      </motion.span>
      <motion.p
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18, duration: 0.26 }}
        className="mt-3 text-[15px] font-semibold text-ink"
      >
        {title}
      </motion.p>
      {desc ? (
        <motion.p
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.24, duration: 0.26 }}
          className="mt-1 text-[13px] text-ink-faint"
        >
          {desc}
        </motion.p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}