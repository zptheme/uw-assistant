// ChecklistFlow —— 问卷式核对清单（beUI Questionnaire 等价实现）。
// 头部环形进度 + 进度条，条目勾选时勾选框描边弹入、文字划除、layout 平滑重排；全部核对完成给出完成态。
// 纯展示 + 回调：勾选状态由调用方持有（不写库）。
// EXPORTS: ChecklistFlow, type ChecklistEntry, type ChecklistFlowProps
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Check, PartyPopper } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ProgressRing } from './ProgressRing';
import { SPRING, SPRING_SNAPPY, EASE_OUT } from './presets';

export interface ChecklistEntry {
  key: string;
  title: string;
  hint?: string;
  critical?: boolean;
  checked: boolean;
}

export interface ChecklistFlowProps {
  entries: ChecklistEntry[];
  onToggle: (key: string) => void;
  /** 已完成时的提示语（不传则不显示完成横幅） */
  doneText?: string;
  /** 头部左侧标题，默认「逐项核对」 */
  heading?: string;
  /** 底部附加动作区（如复制 / 分享按钮） */
  footer?: ReactNode;
  className?: string;
}

export function ChecklistFlow({
  entries,
  onToggle,
  doneText,
  heading = '逐项核对',
  footer,
  className,
}: ChecklistFlowProps) {
  const total = entries.length;
  const done = entries.filter((e) => e.checked).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const allDone = total > 0 && done === total;

  return (
    <div className={className}>
      <div className="flex items-center gap-3 rounded-2xl bg-panel-2/70 px-3 py-2.5">
        <ProgressRing value={done} total={total} size={44} stroke={4.5} tone={allDone ? 'success' : 'primary'} ariaLabel={`已核对 ${done} / ${total}`} />
        <div className="min-w-0 flex-1">
          <p className="text-[0.8125rem] font-semibold leading-snug text-ink">{heading}</p>
          <p className="mt-0.5 text-[0.75rem] text-ink-faint">
            已核对 {done} / {total} 项{!allDone && done > 0 ? ` · 还剩 ${total - done} 项` : ''}
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <motion.div
              className={cn('h-full rounded-full', allDone ? 'bg-success' : 'bg-primary')}
              initial={false}
              animate={{ width: `${pct}%` }}
              transition={SPRING}
            />
          </div>
        </div>
      </div>

      <ul className="mt-2.5 space-y-1.5">
        <AnimatePresence initial={false}>
          {entries.map((it) => {
            const tone = it.critical ? 'text-destructive' : 'text-warning';
            return (
              <motion.li
                key={it.key}
                layout="position"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ ...SPRING_SOFT_MOTION, layout: SPRING }}
              >
                <button
                  type="button"
                  aria-pressed={it.checked}
                  onClick={() => onToggle(it.key)}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors',
                    it.checked
                      ? 'border-success/30 bg-success/8'
                      : it.critical
                        ? 'border-destructive/25 bg-destructive/5'
                        : 'border-card-border bg-card',
                  )}
                >
                  <motion.span
                    className={cn(
                      'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border',
                      it.checked ? 'border-success bg-success text-white' : 'border-card-border bg-background',
                    )}
                    animate={it.checked ? { scale: [1, 1.18, 1] } : { scale: 1 }}
                    transition={SPRING_SNAPPY}
                  >
                    <AnimatePresence initial={false}>
                      {it.checked && (
                        <motion.span
                          key="ck"
                          initial={{ scale: 0, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0, opacity: 0 }}
                          transition={SPRING_SNAPPY}
                          className="flex"
                        >
                          <Check className="size-3.5 text-white" strokeWidth={3} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.span>

                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'min-w-0 flex-1 text-[0.8125rem] font-semibold leading-snug',
                          it.checked ? 'text-ink-faint line-through decoration-ink-faint/60' : 'text-ink',
                        )}
                      >
                        {it.title}
                      </span>
                      {it.critical && !it.checked && (
                        <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[0.625rem] font-semibold text-destructive">关键项</span>
                      )}
                    </span>
                    {it.hint && (
                      <span className={cn('mt-0.5 block text-[0.75rem] leading-relaxed', it.checked ? 'text-ink-faint/70 line-through' : 'text-ink-soft')}>
                        {it.hint}
                      </span>
                    )}
                  </span>

                  {!it.checked && <AlertCircle className={cn('mt-0.5 size-3.5 shrink-0', tone)} />}
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      <AnimatePresence initial={false}>
        {allDone && doneText && (
          <motion.div
            key="done"
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-success/30 bg-success/10 px-3 py-2.5 text-[0.8125rem] font-semibold text-success">
              <motion.span
                initial={{ scale: 0.4, rotate: -18 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={SPRING_SNAPPY}
                className="flex"
              >
                <PartyPopper className="size-4" />
              </motion.span>
              {doneText}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}

const SPRING_SOFT_MOTION = { duration: 0.24, ease: EASE_OUT } as const;

export default ChecklistFlow;