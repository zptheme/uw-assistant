// ModelPicker —— 模型预设选择器（beUI Model Picker 等价实现）。
// 当前服务商下的推荐模型以可点选的卡片排出，选中描边高亮 + layout 滑块；切换服务商时整组弹簧入场。
// EXPORTS: ModelPicker, type ModelPickerOption, type ModelPickerProps
import { AnimatePresence, motion } from 'framer-motion';
import { Layers, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/haptics';
import { SPRING, SPRING_SNAPPY } from './presets';

export interface ModelPickerOption {
  id: string;
  label: string;
  tag?: string;
}

export interface ModelPickerProps {
  models: ModelPickerOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

function tagClass(tag: string): string {
  if (tag === '免费') return 'bg-success/12 text-success';
  if (tag === '推理') return 'bg-primary/12 text-primary';
  if (tag === '快速') return 'bg-warning/15 text-warning';
  return 'bg-muted text-ink-soft';
}

export function ModelPicker({ models, value, onChange, className }: ModelPickerProps) {
  const groupKey = models.map((m) => m.id).join('|');
  const manual = !!value && !models.some((m) => m.id === value);

  if (models.length === 0) return null;

  return (
    <div className={cn('rounded-2xl border border-card-border bg-panel-2/60 p-2.5', className)}>
      <div className="mb-2 flex items-center gap-1.5 px-0.5">
        <Sparkles className="size-3.5 text-primary" />
        <span className="text-[0.75rem] font-semibold text-ink-soft">推荐模型</span>
        <span className="ml-auto text-[0.6875rem] text-ink-faint">点按即可填入</span>
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={groupKey} className="flex flex-wrap gap-1.5">
          {models.map((m, i) => {
            const active = value === m.id;
            return (
              <motion.button
                key={m.id}
                type="button"
                aria-pressed={active}
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...SPRING, delay: Math.min(i * 0.035, 0.18) }}
                whileTap={{ scale: 0.96 }}
                onClick={() => { haptic(); onChange(m.id); }}
                className={cn(
                  'relative flex items-center gap-1.5 rounded-[11px] border px-2.5 py-2 text-left transition-colors',
                  active ? 'border-primary/40 text-ink' : 'border-card-border bg-card text-ink-soft',
                )}
              >
                {active && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={SPRING}
                    className="absolute inset-0 rounded-[11px] bg-primary/10"
                  />
                )}
                <span className="relative text-[0.8125rem] font-semibold leading-none">{m.label}</span>
                {m.tag && (
                  <span className={cn('relative rounded-full px-1.5 py-0.5 text-[0.625rem] font-semibold leading-none', tagClass(m.tag))}>
                    {m.tag}
                  </span>
                )}
                {active && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={SPRING_SNAPPY}
                    className="relative size-1.5 rounded-full bg-primary"
                    aria-hidden
                  />
                )}
              </motion.button>
            );
          })}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {manual && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden px-0.5 pt-1.5 text-[0.6875rem] leading-relaxed text-ink-faint"
          >
            <Layers className="mr-1 inline size-3" />
            当前为手动填写的模型，不在推荐列表内
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export default ModelPicker;