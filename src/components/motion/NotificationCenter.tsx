// NotificationCenter —— 通知中心（beUI Notification Center 等价实现）。
// 铃铛 + 未读角标 + 弹出面板：把「复查到期」「关键告知缺失」两类待办从工作台提示条收进一处，
// 按类型分段筛选；点某条直接跳到对应案例并标为已读；已读记录存 SQLite 偏好，同一提醒不再重复出现。
// 数据完全来自本地 store（cases / docs / followups），不额外查库。
// EXPORTS: NotificationCenter
import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarClock, Check, CheckCheck, FileWarning, Inbox } from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { buildDisclosureChecklist } from '@/domain/disclosure';
import { maskName } from '@/domain/masking';
import { todayISO } from '@/lib/date';
import { usePref } from '@/lib/prefs';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { AnimatedEmpty } from './AnimatedEmpty';
import { SegmentedTabs } from './SegmentedTabs';
import { EASE_OUT, SPRING } from './presets';

type NoticeKind = 'followup' | 'disclosure';

interface NoticeItem {
  id: string;
  kind: NoticeKind;
  title: string;
  desc: string;
  meta: string;
  to: string;
}

function dayDiff(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO}T00:00:00`).getTime();
  const b = new Date(`${toISO}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function NotificationCenter({ className }: { className?: string }) {
  const navigate = useNavigate();
  const ready = useAppStore((s) => s.ready);
  const cases = useAppStore((s) => s.data.cases);
  const docs = useAppStore((s) => s.data.docs);
  const followups = useAppStore((s) => s.data.followups);
  const mask = useAppStore((s) => s.uiMaskNames);

  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState<'all' | NoticeKind>('all');
  const [readRaw, setReadRaw] = usePref<string>('notify.read.v1', '[]');

  const readSet = React.useMemo<Set<string>>(() => {
    try {
      const arr = JSON.parse(readRaw);
      return new Set(Array.isArray(arr) ? (arr as string[]) : []);
    } catch {
      return new Set();
    }
  }, [readRaw]);

  const allItems = React.useMemo<NoticeItem[]>(() => {
    const out: NoticeItem[] = [];
    const today = todayISO();
    const byId = new Map(cases.map((c) => [c.id, c]));
    const nameOf = (n: string) => (mask ? maskName(n) : n);

    // 1) 复查到期（含已逾期）
    const due = followups
      .filter((f) => !f.done && f.due_date && f.due_date <= today)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    for (const f of due) {
      const c = byId.get(f.case_id);
      if (!c) continue;
      const late = dayDiff(f.due_date, today);
      out.push({
        id: `f:${f.id}`,
        kind: 'followup',
        title: `复查到期：${nameOf(c.applicant_name)}`,
        desc: `${c.disease_name} · 应于 ${f.due_date} 复查`,
        meta: late > 0 ? `已逾期 ${late} 天` : '今天到期',
        to: `/cases/${c.id}`,
      });
    }

    // 2) 关键告知缺失
    for (const c of cases) {
      if (c.status === 'archived') continue;
      const items = buildDisclosureChecklist(c, docs.filter((d) => d.case_id === c.id));
      const missing = items.filter((i) => i.critical && !i.filled);
      if (missing.length === 0) continue;
      out.push({
        id: `d:${c.id}`,
        kind: 'disclosure',
        title: `资料待补：${nameOf(c.applicant_name)}`,
        desc: `缺：${missing.slice(0, 2).map((m) => m.label).join('、')}${missing.length > 2 ? ` 等 ${missing.length} 项` : ''}`,
        meta: `${missing.length} 项关键告知`,
        to: `/cases/${c.id}`,
      });
    }
    return out;
  }, [cases, docs, followups, mask]);

  const unread = React.useMemo(() => allItems.filter((i) => !readSet.has(i.id)), [allItems, readSet]);
  const followupCount = unread.filter((i) => i.kind === 'followup').length;
  const disclosureCount = unread.filter((i) => i.kind === 'disclosure').length;
  const shown = tab === 'all' ? unread : unread.filter((i) => i.kind === tab);

  const markRead = (ids: string[]) => {
    if (ids.length === 0) return;
    setReadRaw(
      JSON.stringify([...Array.from(readSet), ...ids].slice(-200)),
    );
  };

  const openItem = (it: NoticeItem) => {
    haptic();
    markRead([it.id]);
    setOpen(false);
    navigate(it.to);
  };

  if (!ready) return null;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={`通知，${unread.length} 条待处理`}
          className={cn(
            'hero-pill relative !px-2',
            className,
          )}
        >
          <Bell className="size-3.5" />
          {unread.length > 0 && (
            <motion.span
              key={unread.length}
              initial={{ scale: 0.4 }}
              animate={{ scale: 1 }}
              transition={SPRING}
              className="absolute -right-1 -top-1 flex h-[1.05rem] min-w-[1.05rem] items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] font-semibold leading-none text-white"
            >
              {unread.length > 99 ? '99+' : unread.length}
            </motion.span>
          )}
        </button>
      </PopoverPrimitive.Trigger>

      <AnimatePresence>
        {open && (
          <PopoverPrimitive.Portal forceMount>
            <PopoverPrimitive.Content
              align="end"
              sideOffset={8}
              collisionPadding={12}
              className="z-[70] w-[min(92vw,360px)] border-0 bg-transparent p-0 shadow-none outline-none"
            >
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={SPRING}
                style={{ transformOrigin: 'top right' }}
                className="solid-panel overflow-hidden rounded-2xl border border-card-border shadow-[var(--shadow-panel)]"
              >
                <div className="flex items-center justify-between gap-2 px-3.5 pb-1 pt-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[0.9375rem] font-semibold text-ink">待处理提醒</span>
                    <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-primary">
                      {unread.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={unread.length === 0}
                    onClick={() => {
                      haptic();
                      markRead(unread.map((i) => i.id));
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-lg px-1.5 text-[0.75rem] font-semibold text-primary disabled:opacity-40"
                  >
                    <CheckCheck className="size-3.5" /> 全部已读
                  </button>
                </div>

                <SegmentedTabs
                  ariaLabel="通知筛选"
                  className="mx-3 mt-1.5"
                  value={tab}
                  onChange={(v) => setTab(v as 'all' | NoticeKind)}
                  items={[
                    { value: 'all', label: '全部', count: unread.length },
                    { value: 'followup', label: '复查', count: followupCount },
                    { value: 'disclosure', label: '资料', count: disclosureCount },
                  ]}
                />

                <div className="mt-1.5 max-h-[52vh] overflow-y-auto overscroll-contain p-1.5">
                  <AnimatePresence initial={false} mode="popLayout">
                    {shown.map((it) => (
                      <motion.div
                        key={it.id}
                        layout
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 28, height: 0 }}
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="flex items-start overflow-hidden rounded-xl transition-colors hover:bg-panel-2"
                      >
                        <button
                          type="button"
                          onClick={() => openItem(it)}
                          className="flex min-w-0 flex-1 items-start gap-2.5 p-2.5 text-left active:scale-[0.99]"
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
                              it.kind === 'followup'
                                ? 'bg-warning/12 text-warning'
                                : 'bg-primary/10 text-primary',
                            )}
                          >
                            {it.kind === 'followup' ? (
                              <CalendarClock className="size-4" />
                            ) : (
                              <FileWarning className="size-4" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.8125rem] font-semibold text-ink">{it.title}</span>
                            <span className="mt-0.5 block truncate text-[0.75rem] text-ink-soft">{it.desc}</span>
                            <span className="mt-1 block text-[0.6875rem] text-ink-faint">{it.meta}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label="标为已读"
                          onClick={() => {
                            haptic(8);
                            markRead([it.id]);
                          }}
                          className="mr-1.5 mt-2.5 flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-card hover:text-primary active:scale-90"
                        >
                          <Check className="size-3.5" />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  {shown.length === 0 && (
                    <AnimatedEmpty
                      compact
                      icon={<Inbox />}
                      title="没有待处理提醒"
                      desc={tab === 'all' ? '到期复查与关键资料缺口会出现在这里' : '这一类暂时清空了'}
                    />
                  )}
                </div>

                <p className="border-t border-border/60 px-3.5 py-2 text-[0.6875rem] leading-relaxed text-ink-faint">
                  标为已读只归档提醒，不会修改案例与随访记录。
                </p>
              </motion.div>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        )}
      </AnimatePresence>
    </PopoverPrimitive.Root>
  );
}

export default NotificationCenter;