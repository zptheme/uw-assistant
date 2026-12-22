// PromptLibrary —— 提问提示库（beUI Prompt Library 等价实现）。
// 分组（SegmentedTabs）+ 布局动画列表；页面内不放搜索框，统一使用顶栏右上角全局搜索。
// EXPORTS: PromptLibrary, type PromptGroup, type PromptLibraryProps
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/haptics';
import { SegmentedTabs } from './SegmentedTabs';
import { SPRING_SNAPPY } from './presets';

export interface PromptGroup {
  value: string;
  label: string;
  prompts: string[];
}

export interface PromptLibraryProps {
  groups: PromptGroup[];
  onPick: (prompt: string) => void;
  className?: string;
}

export function PromptLibrary({ groups, onPick, className }: PromptLibraryProps) {
  const [tab, setTab] = useState(groups[0]?.value ?? '');

  const rows = useMemo(() => {
    const g = groups.find((x) => x.value === tab) ?? groups[0];
    return (g?.prompts ?? []).map((p) => ({ prompt: p }));
  }, [groups, tab]);

  if (groups.length === 0) return null;

  return (
    <div className={cn('w-full', className)}>
      <SegmentedTabs
        items={groups.map((g) => ({ value: g.value, label: g.label }))}
        value={tab}
        onChange={(v) => { haptic(); setTab(v); }}
        ariaLabel="问题分类"
      />

      <ul className="mt-2.5 grid gap-2">
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map((r, i) => (
            <motion.li
              key={r.prompt}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ ...SPRING_SNAPPY, delay: Math.min(i * 0.03, 0.15) }}
            >
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => { haptic(); onPick(r.prompt); }}
                className="group flex h-full w-full items-center gap-2.5 rounded-[18px] border border-border bg-card px-3.5 py-3 text-left shadow-[0_4px_14px_hsl(244_47%_20%/0.04)] transition-colors hover:border-primary/40"
              >
                <span className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink-soft group-hover:text-ink">{r.prompt}</span>
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-ink-faint transition-colors group-hover:bg-primary-soft group-hover:text-primary">
                  <ArrowUpRight className="size-3.5" />
                </span>
              </motion.button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

export default PromptLibrary;