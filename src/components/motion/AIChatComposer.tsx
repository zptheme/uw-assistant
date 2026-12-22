// AIChatComposer —— AI 对话输入器（beUI Agent Chat Input 等价实现）。
// 高度随内容自增（最高约 4 行）；Enter 发送、Shift+Enter 换行；发送中按钮图标切换为旋转 loader。
// EXPORTS: AIChatComposer, type AIChatComposerProps
import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SPRING_SNAPPY } from './presets';

export interface AIChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  sending?: boolean;
  /** 仅禁用发送按钮（例如未配置模型），输入框仍可编辑 */
  sendDisabled?: boolean;
  placeholder?: string;
  onFocus?: () => void;
  className?: string;
}

export function AIChatComposer({
  value,
  onChange,
  onSend,
  sending = false,
  sendDisabled = false,
  placeholder = '继续问小保……',
  onFocus,
  className,
}: AIChatComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [value]);

  const submit = () => {
    if (sending || !value.trim()) return;
    onSend();
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className={cn(
        'flex items-end gap-2 rounded-[26px] border border-border bg-card py-1.5 pl-4 pr-1.5 shadow-[0_10px_26px_hsl(234_80%_60%/0.16)] transition-colors focus-within:border-primary/45',
        className,
      )}
    >
      <Sparkles className="mb-2.5 size-4 shrink-0 text-primary/70" aria-hidden />
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={placeholder}
        enterKeyHint="send"
        className="max-h-[132px] min-h-[38px] flex-1 resize-none bg-transparent py-2 text-[0.9375rem] leading-relaxed text-ink outline-none placeholder:text-ink-faint"
      />
      <motion.button
        type="submit"
        aria-label="发送"
        disabled={!value.trim() || sending || sendDisabled}
        whileTap={value.trim() && !sending && !sendDisabled ? { scale: 0.9 } : undefined}
        transition={SPRING_SNAPPY}
        className="cta-grad mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
      >
        <AnimatePresence mode="wait" initial={false}>
          {sending ? (
            <motion.span
              key="loading"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              className="flex"
            >
              <motion.span
                className="size-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground"
                animate={{ rotate: 360 }}
                transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
              />
            </motion.span>
          ) : (
            <motion.span
              key="send"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex"
            >
              <ArrowUp className="size-4" strokeWidth={2.6} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </form>
  );
}

export default AIChatComposer;