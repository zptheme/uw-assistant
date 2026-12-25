// SuggestDropdown —— 输入联想下拉（beUI Animated Dropdown 等价实现）。
// 贴着输入框下沿弹簧展开；选项逐条错峰入场；↑↓ 切换、Enter 选中、Esc 收起；
// 命中关键词片段高亮（整词不命中时退化为最长前缀）；点击外部收起。
// 键盘监听挂在 window 捕获阶段 —— 焦点始终留在输入框里，不抢焦点、不弹软键盘。
// EXPORTS: SuggestDropdown, highlightMatch, type SuggestItem, type SuggestDropdownProps
import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { SPRING, SPRING_SOFT, EASE_OUT } from './presets';

export interface SuggestItem {
  id: string;
  label: string;
  /** 右侧辅助信息（如疾病分类） */
  meta?: string;
}

export interface SuggestDropdownProps {
  items: SuggestItem[];
  /** 当前输入内容，用于高亮与重置选中/收起状态 */
  query: string;
  onPick: (item: SuggestItem) => void;
  /** 展开方向：默认贴在输入框下方；底部固定的输入条用 top 向上展开 */
  placement?: 'bottom' | 'top';
  /** 列表底部提示文案（例如「上下滑动查看更多相关词」） */
  hint?: string;
  className?: string;
}

/**
 * 把 text 里命中的关键词片段包成高亮 mark。
 * 先找完整 query；找不到则从长到短退化为前缀（≥2 字），例如「乙肝携带」可高亮「乙肝」。
 */
export function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  let len = Math.min(q.length, text.length);
  let idx = -1;
  while (len >= 2) {
    idx = lower.indexOf(qLower.slice(0, len));
    if (idx >= 0) break;
    len -= 1;
  }
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-primary/12 px-0.5 text-primary">{text.slice(idx, idx + len)}</mark>
      {text.slice(idx + len)}
    </>
  );
}

export function SuggestDropdown({ items, query, onPick, placement = 'bottom', hint, className }: SuggestDropdownProps) {
  const hlId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const up = placement === 'top';
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const open = !dismissed && items.length > 0;

  // 输入变化：重新展开、选中回到第一条
  useEffect(() => {
    setDismissed(false);
    setActive(0);
  }, [query]);

  // 列表变短时把选中项夹回范围内
  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(0, items.length - 1)));
  }, [items.length]);

  // 键盘上下移动时，把当前选中项滚进可视区（长列表可滑动查看）
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    const el = list.querySelectorAll<HTMLElement>('[role="option"]')[active];
    if (!el) return;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [active, open, items.length]);

  // 键盘：焦点在输入框里，监听挂 window 捕获阶段，命中后阻止表单提交
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((i) => (i + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => (i - 1 + items.length) % items.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const it = items[active];
        if (it) onPick(it);
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') e.preventDefault();
        setDismissed(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, items, active, onPick]);

  // 点击外部收起（点在输入框/下拉内部不算）
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const root = rootRef.current;
      const scope = root?.parentElement ?? root;
      if (root && scope && !scope.contains(e.target as Node)) setDismissed(true);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={rootRef}
          role="listbox"
          aria-label="疾病联想"
          initial={{ opacity: 0, y: up ? 6 : -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: up ? 4 : -4, scale: 0.98 }}
          transition={SPRING_SOFT}
          style={{ transformOrigin: up ? 'bottom center' : 'top center' }}
          className={cn(
            'absolute inset-x-0 z-30 overflow-hidden rounded-xl border border-card-border bg-popover p-1 shadow-[var(--shadow-panel)]',
            up ? 'bottom-[calc(100%+8px)]' : 'top-[calc(100%+6px)]',
            className,
          )}
        >
          <div ref={listRef} className="kb-suggest-scroll max-h-[min(21rem,42dvh)] overflow-y-auto overscroll-contain">
            {items.map((it, i) => {
              const on = i === active;
              return (
                <button
                  key={it.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => onPick(it)}
                  className={cn(
                    'relative flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                    on ? 'text-ink' : 'text-ink-soft',
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId={hlId}
                      transition={SPRING}
                      className="absolute inset-0 rounded-lg bg-primary/10"
                    />
                  )}
                  <motion.span
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, ease: EASE_OUT, delay: Math.min(i * 0.03, 0.18) }}
                    className="relative min-w-0 flex-1 truncate text-[0.875rem] font-medium"
                  >
                    {highlightMatch(it.label, query)}
                  </motion.span>
                  {it.meta && (
                    <span className="relative shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[0.6875rem] text-ink-faint">
                      {it.meta}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {hint && (
            <div className="mt-1 flex items-center justify-center gap-1 border-t border-border/60 px-2 pb-1 pt-1.5 text-[10px] font-medium tracking-wide text-ink-faint">
              <span className="inline-block h-1 w-1 rounded-full bg-primary/50" aria-hidden />
              {hint}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default SuggestDropdown;