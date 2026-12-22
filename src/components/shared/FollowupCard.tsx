// 复查提醒卡：延期 / 除外结论的到期跟进（数据来自 uw_followups，经 app-store 镜像）。
// 只对「延期/除外/加费」等需跟进的结论给醒目提示；任何结论都允许手动设置。
// EXPORTS: default FollowupCard

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CalendarClock, Check, Plus, Trash2, Undo2 } from 'lucide-react';
import { SPRING_SNAPPY } from '@/components/motion/presets';
import { EASE_OUT } from '@/lib/motion';
import type { IUwFollowup, UwConclusion } from '@/data/types';
import { CONCLUSION_META } from '@/data/types';
import { useNow } from '@/hooks/use-now';
import { diffDaysISO, todayISO, addDaysISO } from '@/lib/date';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormDialog } from '@/components/shared/FormDialog';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';

interface FollowupCardProps {
  conclusion: UwConclusion | null;
  followups: IUwFollowup[];
  onSave: (dueDate: string, note: string) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  /** 到期（含已逾期）时一键重新评估，复用案例详情页的评估链路 */
  onReassess?: () => void;
}

function dueText(due: string, nowMs: number): { text: string; tone: 'overdue' | 'soon' | 'normal' } {
  const days = diffDaysISO(todayISO(nowMs), due) ?? 0;
  if (days < 0) return { text: `逾期 ${Math.abs(days)} 天`, tone: 'overdue' };
  if (days === 0) return { text: '今日到期', tone: 'soon' };
  if (days <= 7) return { text: `${days} 天后到期`, tone: 'soon' };
  return { text: `${days} 天后到期`, tone: 'normal' };
}

export default function FollowupCard({ conclusion, followups, onSave, onToggle, onDelete, onReassess }: FollowupCardProps) {
  const [dialog, setDialog] = useState(false);
  const [dueDate, setDueDate] = useState(() => addDaysISO(todayISO(), 30));
  const [note, setNote] = useState('');
  const needsFollow = conclusion === 'deferred' || conclusion === 'excluded' || conclusion === 'rated';
  const nowMs = useNow();
  const active = followups.filter((f) => !f.done);
  const done = followups.filter((f) => f.done);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueDate) return;
    onSave(dueDate, note);
    setDialog(false);
    setNote('');
  };

  return (
    <section className="m-card p-5">
      <div className="mb-2 flex items-center gap-2">
        <BellRing className="size-4 text-primary" />
        <h2 className="t-h3 text-ink">复查提醒</h2>
        <button
          type="button"
          className="ml-auto inline-flex items-center gap-1 rounded-full bg-primary-soft px-3 py-1.5 text-[12.5px] font-semibold leading-none text-primary transition-transform active:scale-95"
          onClick={() => { haptic(); setDueDate(addDaysISO(todayISO(), 30)); setDialog(true); }}
        >
          <Plus className="size-3.5" /> 设置
        </button>
      </div>

      {needsFollow && (
        <p className="mb-2.5 rounded-[14px] bg-warning-soft px-3 py-2 text-[12px] leading-relaxed text-warning">
          「{conclusion ? CONCLUSION_META[conclusion].label : ''}」结论建议设定复查日期，到期后会在首页与通知栏提醒。
        </p>
      )}

      {active.length === 0 && done.length === 0 ? (
        <p className="py-1 text-center text-[13px] text-ink-faint">暂无复查提醒。</p>
      ) : (
        <motion.div layout className="space-y-2">
          <AnimatePresence initial={false}>
            {[...active, ...done].map((f) => {
              const d = dueText(f.due_date, nowMs);
              return (
                <motion.div
                  key={f.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -18, scale: 0.98 }}
                  transition={{ duration: 0.22, ease: EASE_OUT, layout: { duration: 0.24, ease: EASE_OUT } }}
                  className={cn('flex items-center gap-2 rounded-[14px] px-3 py-2.5', f.done ? 'bg-muted opacity-70' : 'bg-muted/70')}
                >
                  <motion.button
                    type="button"
                    aria-label={f.done ? '取消完成' : '标记完成'}
                    whileTap={{ scale: 0.86 }}
                    onClick={() => { haptic(); onToggle(f.id); }}
                    className={cn(
                      'flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                      f.done ? 'border-success bg-success text-white' : 'border-border bg-card text-transparent',
                    )}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {f.done ? (
                        <motion.span
                          key="done"
                          initial={{ scale: 0.4, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.4, opacity: 0 }}
                          transition={SPRING_SNAPPY}
                          className="flex"
                        >
                          <Check className="size-3.5" strokeWidth={3} />
                        </motion.span>
                      ) : (
                        <motion.span
                          key="todo"
                          initial={{ scale: 0.6, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.6, opacity: 0 }}
                          transition={SPRING_SNAPPY}
                          className="flex"
                        >
                          <CalendarClock className="size-3.5 text-ink-faint" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      {f.due_date}
                      {!f.done && (
                        <span className={cn(
                          'rounded-full px-2 py-0.5 text-[11px] font-medium',
                          d.tone === 'overdue' ? 'bg-danger-soft text-destructive' : d.tone === 'soon' ? 'bg-warning-soft text-warning' : 'bg-card text-ink-faint',
                        )}>{d.text}</span>
                      )}
                      {!!f.done && <span className="text-[11px] text-success">已完成</span>}
                    </p>
                    {f.note && <p className="mt-0.5 truncate text-[12px] text-ink-faint">{f.note}</p>}
                  </div>
                  <button type="button" aria-label="删除提醒" onClick={() => { haptic(); onDelete(f.id); }} className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-faint transition-colors hover:text-destructive">
                    {f.done ? <Undo2 className="size-3.5" /> : <Trash2 className="size-3.5" />}
                  </button>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}

      {onReassess && active.some((f) => dueText(f.due_date, nowMs).tone !== 'normal') && (
        <button
          type="button"
          onClick={() => { haptic(); onReassess(); }}
          className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-primary-soft text-[13px] font-semibold text-primary transition-transform active:scale-[0.99]"
        >
          复查已到期 · 一键重新评估并对比结论
        </button>
      )}

      <FormDialog
        open={dialog}
        title="设置复查提醒"
        submitText="保存提醒"
        onSubmit={submit}
        onOpenChange={setDialog}
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>复查日期 *</Label>
            <Input className="h-12" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>备注</Label>
            <Input className="h-12" value={note} onChange={(e) => setNote(e.target.value)} placeholder="如：复查甲功 / 提供近期超声" />
          </div>
          <p className="text-[12px] leading-relaxed text-ink-faint">到期当天在首页与系统通知栏提醒一次，同一条不重复打扰。</p>
        </div>
      </FormDialog>
    </section>
  );
}