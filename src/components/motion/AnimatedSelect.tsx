// AnimatedSelect —— 胶囊触发器 + 向下掉出的选项菜单（beUI Animated Select 等价实现）。
// · 高亮块用 layoutId 在选项之间滑动；当前选中项带勾；
// · 支持分组、描述行、搜索过滤、键盘（↑↓ / Enter / Esc / Tab 关闭）。
// EXPORTS: AnimatedSelect, type AnimatedSelectOption, type AnimatedSelectProps
import * as React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SPRING, SPRING_SOFT } from './presets';

export interface AnimatedSelectOption {
  value: string;
  label: string;
  desc?: string;
  icon?: React.ReactNode;
  group?: string;
}

export interface AnimatedSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: AnimatedSelectOption[];
  placeholder?: string;
  className?: string;
  menuClassName?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** md：表单字段（h-12）；sm：筛选条内的紧凑胶囊（h-9） */
  size?: 'md' | 'sm';
}

export function AnimatedSelect({
  value,
  onChange,
  options,
  placeholder = '请选择',
  className,
  menuClassName,
  searchable = false,
  searchPlaceholder = '搜索…',
  ariaLabel,
  disabled = false,
  size = 'md',
}: AnimatedSelectProps) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const hlId = React.useId();
  const listId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [activeIdx, setActiveIdx] = React.useState(0);

  const selected = options.find((o) => o.value === value);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || (o.desc ?? '').toLowerCase().includes(q),
    );
  }, [options, query]);

  // 打开时把高亮落到当前选中项
  React.useEffect(() => {
    if (!open) return;
    const i = filtered.findIndex((o) => o.value === value);
    setActiveIdx(i >= 0 ? i : 0);
    setQuery('');
    // 只在打开瞬间同步一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 点击外部关闭
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const close = () => setOpen(false);
  const pick = (opt: AnimatedSelectOption | undefined) => {
    if (!opt) return;
    onChange(opt.value);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(filtered[activeIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close();
    }
  };

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        className={cn(
          size === 'sm'
            ? 'flex h-9 w-full items-center justify-between gap-2 rounded-full border bg-card px-3 text-left text-[0.75rem] [border-color:var(--border)] transition-colors'
            : 'flex h-12 w-full items-center justify-between gap-2 rounded-[0.75rem] border bg-card px-3.5 text-left text-base [border-color:var(--border-strong)] transition-colors',
          open && 'border-primary ring-2 ring-primary/15',
          disabled && 'opacity-50',
        )}
      >
        <span className={cn('flex min-w-0 items-center gap-1.5 truncate', !selected && 'text-ink-faint')}>
          {selected?.icon}
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-ink-faint transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={SPRING_SOFT}
            style={{ transformOrigin: 'top center' }}
            className={cn(
              'absolute left-0 right-0 z-40 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-card-border bg-popover p-1 shadow-[var(--shadow-panel)]',
              size === 'sm' ? 'top-[calc(100%+4px)]' : 'top-[calc(100%+6px)]',
              menuClassName,
            )}
          >
            {searchable && (
              <div className="sticky top-0 z-10 mb-1 flex items-center gap-1.5 rounded-lg bg-popover px-2 py-1.5">
                <Search className="size-3.5 shrink-0 text-ink-faint" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  onKeyDown={onKeyDown}
                  placeholder={searchPlaceholder}
                  className="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-ink outline-none placeholder:text-ink-faint"
                />
              </div>
            )}

            {filtered.length === 0 ? (
              <p className="px-2.5 py-3 text-center text-[0.75rem] text-ink-faint">没有匹配项</p>
            ) : (
              filtered.map((opt, i) => {
                const prevGroup = i > 0 ? filtered[i - 1].group : undefined;
                const showGroup = !!opt.group && opt.group !== prevGroup;
                const active = i === activeIdx;
                const isSelected = opt.value === value;
                return (
                  <React.Fragment key={opt.value || '__empty__'}>
                    {showGroup && (
                      <p className="px-2.5 pb-1 pt-2 text-[0.6875rem] font-semibold text-ink-faint">{opt.group}</p>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => e.preventDefault()}
                      onPointerEnter={() => setActiveIdx(i)}
                      onClick={() => pick(opt)}
                      className={cn(
                        'relative flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                        active ? 'text-ink' : 'text-ink-soft',
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId={hlId}
                          transition={SPRING}
                          className="absolute inset-0 rounded-lg bg-primary/10"
                        />
                      )}
                      {opt.icon && <span className="relative shrink-0">{opt.icon}</span>}
                      <span className="relative min-w-0 flex-1">
                        <span className={cn('block truncate text-[0.8125rem]', isSelected && 'font-semibold text-primary')}>
                          {opt.label}
                        </span>
                        {opt.desc && (
                          <span className="mt-0.5 block truncate text-[0.6875rem] text-ink-faint">{opt.desc}</span>
                        )}
                      </span>
                      {isSelected && <Check className="relative size-3.5 shrink-0 text-primary" />}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default AnimatedSelect;