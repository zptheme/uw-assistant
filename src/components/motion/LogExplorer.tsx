// LogExplorer —— 操作留痕浏览器（beUI Audit Trail / Log Explorer 等价实现）。
// 动作类型胶囊（带计数）+ 关键词搜索 + 时间线式列表；点按行展开完整详情，切换筛选时逐行入场。
// EXPORTS: LogExplorer, type LogEntry, type LogExplorerProps
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, History, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/haptics';
import { AnimatedEmpty } from './AnimatedEmpty';
import { EASE_OUT } from './presets';

export interface LogEntry {
  id: string;
  action: string;
  detail: string;
  time: string;
}

export interface LogExplorerProps {
  rows: LogEntry[];
  /** 初始显示条数（底部「显示更多」每次再追加同样数量） */
  pageSize?: number;
  className?: string;
}

const ACTION_TONE: Record<string, string> = {
  核保案例: 'bg-primary/10 text-primary',
  核保评估: 'bg-success/12 text-success',
  人工复核: 'bg-warning/15 text-warning',
  病史资料: 'bg-muted text-ink-soft',
  复查提醒: 'bg-primary/8 text-ink-soft',
  导出: 'bg-muted text-ink-soft',
};

export function LogExplorer({ rows, pageSize = 8, className }: LogExplorerProps) {
  const [act, setAct] = useState('all');
  const [q, setQ] = useState('');
  const [visible, setVisible] = useState(pageSize);
  const [expanded, setExpanded] = useState<string | null>(null);
  const query = q.trim();

  const actions = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.action, (m.get(r.action) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (act !== 'all' && r.action !== act) return false;
      if (query && !r.action.includes(query) && !r.detail.includes(query)) return false;
      return true;
    });
  }, [rows, act, query]);

  useEffect(() => {
    setVisible(pageSize);
    setExpanded(null);
  }, [act, query, pageSize]);

  // 如果当前选中的动作已不存在（例如被清理），回到「全部」
  useEffect(() => {
    if (act !== 'all' && !actions.some(([a]) => a === act)) setAct('all');
  }, [actions, act]);

  if (rows.length === 0) {
    return (
      <div className={className}>
        <AnimatedEmpty compact icon={<History />} title="暂无操作记录" desc="新建案例、发起评估后会在这里留痕" />
      </div>
    );
  }

  const shown = filtered.slice(0, visible);
  const rest = filtered.length - shown.length;

  return (
    <div className={className}>
      {/* 搜索 */}
      <div className="flex h-9 items-center gap-2 rounded-xl border border-card-border bg-panel-2 px-3">
        <Search className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索动作或内容"
          className="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-ink outline-none placeholder:text-ink-faint"
        />
        {q && (
          <button type="button" aria-label="清空搜索" onClick={() => setQ('')} className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-ink-faint">
            <X className="size-3" />
          </button>
        )}
      </div>

      {/* 动作筛选胶囊：横向滑动，不撑破卡片 */}
      <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        <FilterChip active={act === 'all'} onClick={() => { haptic(); setAct('all'); }} label="全部" count={rows.length} />
        {actions.map(([a, n]) => (
          <FilterChip key={a} active={act === a} onClick={() => { haptic(); setAct(a); }} label={a} count={n} />
        ))}
      </div>

      {filtered.length === 0 ? (
        <AnimatedEmpty compact icon={<Search />} title="没有匹配的操作记录" desc="换个动作类型或关键词试试" />
      ) : (
        <>
          <ul key={`${act}|${query}`} className="relative mt-2.5 space-y-0">
            <AnimatePresence>
              {shown.map((r, i) => {
                const open = expanded === r.id;
                return (
                  <motion.li
                    key={r.id}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22, ease: EASE_OUT, delay: Math.min(i * 0.025, 0.15) }}
                    className="relative flex gap-2.5 pb-2 last:pb-0"
                  >
                    {/* 时间线圆点 */}
                    <span className="flex w-2 shrink-0 justify-center" aria-hidden>
                      <span className="mt-1.5 size-2 rounded-full bg-primary/70 ring-2 ring-primary/15" />
                    </span>

                    <button
                      type="button"
                      onClick={() => { haptic(); setExpanded(open ? null : r.id); }}
                      aria-expanded={open}
                      className="min-w-0 flex-1 rounded-xl bg-panel-2/60 px-2.5 py-2 text-left transition-colors hover:bg-panel-2"
                    >
                      <span className="flex items-center gap-2">
                        <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none', ACTION_TONE[r.action] ?? 'bg-muted text-ink-soft')}>
                          {r.action}
                        </span>
                        <span className="ml-auto shrink-0 text-[0.6875rem] tabular-nums text-ink-faint">{r.time}</span>
                        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2, ease: EASE_OUT }} className="flex shrink-0 text-ink-faint">
                          <ChevronDown className="size-3.5" />
                        </motion.span>
                      </span>
                      <span className={cn('mt-1 block text-[0.75rem] leading-relaxed text-ink-soft', !open && 'truncate')}>
                        {r.detail}
                      </span>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>

          {rest > 0 && (
            <button
              type="button"
              onClick={() => { haptic(); setVisible((v) => v + pageSize); }}
              className="mt-2 w-full rounded-xl border border-card-border bg-background py-2 text-[0.75rem] font-semibold text-ink-soft transition-colors hover:border-primary/40 hover:text-primary"
            >
              显示更多（还有 {rest} 条）
            </button>
          )}
          {rest === 0 && filtered.length > pageSize && (
            <button
              type="button"
              onClick={() => { haptic(); setVisible(pageSize); }}
              className="mt-2 w-full rounded-xl py-1.5 text-[0.75rem] text-ink-faint transition-colors hover:text-ink-soft"
            >
              收起，只显示前 {pageSize} 条
            </button>
          )}
        </>
      )}
    </div>
  );
}

function FilterChip({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-[0.75rem] font-semibold leading-none transition-colors',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-card-border bg-card text-ink-soft',
      )}
    >
      {label}
      <span className={cn('rounded-full px-1 text-[0.625rem] leading-[1.35]', active ? 'bg-primary-foreground/20' : 'bg-muted text-ink-faint')}>{count}</span>
    </button>
  );
}

export default LogExplorer;