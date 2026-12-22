// 结论分布条：把评估记录的七档结论占比压成一条可点按的堆叠条。
// 段宽与条数成正比，切换筛选时用 layout 弹簧过渡；点按某一段即按该档位筛选，淡出其余段。
// EXPORTS: ConclusionBar
import { motion } from 'framer-motion';
import { CONCLUSION_META, type UwConclusion } from '@/data/types';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/haptics';
import { SPRING } from '@/components/motion/presets';
import { conclusionToneBg } from './conclusionTone';

interface ConclusionBarProps {
  counts: Map<UwConclusion, number>;
  total: number;
  /** 当前选中的档位（'all' 表示未筛选） */
  active?: UwConclusion | 'all';
  onSelect: (c: UwConclusion) => void;
  className?: string;
}

export function ConclusionBar({ counts, total, active = 'all', onSelect, className }: ConclusionBarProps) {
  if (total <= 0) return null;
  const keys = (Object.keys(CONCLUSION_META) as UwConclusion[]).filter((c) => (counts.get(c) ?? 0) > 0);

  return (
    <div className={className}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[0.75rem] font-semibold text-ink-soft">结论分布</span>
        <span className="text-[0.6875rem] text-ink-faint">点按色条按档位筛选</span>
      </div>
      <div className="flex h-3 w-full items-stretch gap-[3px] overflow-hidden rounded-full" role="group" aria-label="结论分布">
        {keys.map((c) => {
          const n = counts.get(c) ?? 0;
          const pct = Math.round((n / total) * 100);
          const dim = active !== 'all' && active !== c;
          const on = active === c;
          return (
            <motion.button
              key={c}
              type="button"
              layout
              transition={SPRING}
              style={{ flexGrow: n, flexBasis: 0 }}
              title={`${CONCLUSION_META[c].label} ${n} 条 · ${pct}%`}
              aria-label={`${CONCLUSION_META[c].label} ${n} 条，占 ${pct}%`}
              aria-pressed={on}
              onClick={() => { haptic(); onSelect(c); }}
              className={cn(
                'h-full min-w-[8px] cursor-pointer rounded-full transition-[opacity,transform] duration-200',
                conclusionToneBg(c),
                dim && 'opacity-25',
                on && 'ring-2 ring-primary/35 ring-offset-1 ring-offset-card',
              )}
            />
          );
        })}
      </div>
    </div>
  );
}

export default ConclusionBar;