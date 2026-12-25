// AIChatComposer —— AI 对话输入器（beUI Agent Chat Input 等价实现）。
// 高度随内容自增（最高约 4 行）；Enter 发送、Shift+Enter 换行；生成中按钮变为「停止生成」。
// EXPORTS: AIChatComposer, type AIChatComposerProps
import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Paperclip, Sparkles, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SPRING_SNAPPY } from './presets';

export interface AIChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** 生成中点击停止按钮（未传时生成中按钮仅显示 loading 且不可点） */
  onStop?: () => void;
  sending?: boolean;
  /** 仅禁用发送按钮（例如未配置模型），输入框仍可编辑 */
  sendDisabled?: boolean;
  placeholder?: string;
  /** 是否允许不带文字只发送附件（例如只上传报告照片让 AI 分析） */
  canSendWithoutText?: boolean;
  /** 点回形针：打开相册 / 拍照选择病历或检查报告 */
  onAttach?: () => void;
  attaching?: boolean;
  attachDisabled?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  className?: string;
}

export function AIChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  sending = false,
  sendDisabled = false,
  placeholder = '继续问小保……',
  canSendWithoutText = false,
  onAttach,
  attaching = false,
  attachDisabled = false,
  onFocus,
  onBlur,
  className,
}: AIChatComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    // 空值固定单行高度，避免长 placeholder 换行把空输入框撑高；高度按整行对齐，封顶 5 行不露半行
    el.style.height = `${value ? Math.min(el.scrollHeight, 114) : 26}px`;
  }, [value]);

  const ready = Boolean(value.trim()) || canSendWithoutText;
  const submit = () => {
    if (sending || !ready) return;
    onSend();
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className={cn(
        'rounded-[24px] border border-border bg-card px-2.5 pb-2 pt-2 shadow-[0_10px_26px_hsl(234_80%_60%/0.16)] transition-colors focus-within:border-primary/45',
        className,
      )}
    >
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={placeholder}
        enterKeyHint="send"
        className="block max-h-[114px] min-h-[26px] w-full resize-none overflow-y-auto overscroll-contain bg-transparent px-1.5 pb-0 pt-1 text-[0.9375rem] leading-[22px] text-ink outline-none placeholder:text-ink-faint"
      />
      <div className="mt-1 flex items-center justify-between gap-2 px-0.5">
        {onAttach ? (
          <button
            type="button"
            aria-label="上传病历或检查报告"
            title="上传病历 / 检查报告"
            disabled={attaching || attachDisabled}
            onClick={onAttach}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft/70 text-primary transition-transform active:scale-90 disabled:opacity-40"
          >
            {attaching ? (
              <span className="size-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-hidden />
            ) : (
              <Paperclip className="size-[17px]" strokeWidth={2.2} aria-hidden />
            )}
          </button>
        ) : (
          <span className="grid size-9 shrink-0 place-items-center text-primary/70" aria-hidden>
            <Sparkles className="size-4" />
          </span>
        )}
        <motion.button
          type={sending && onStop ? 'button' : 'submit'}
          aria-label={sending && onStop ? '停止生成' : '发送'}
          onClick={sending && onStop ? onStop : undefined}
          disabled={sending && onStop ? false : (!ready || sending || sendDisabled)}
          whileTap={(ready || (sending && onStop)) && !sendDisabled ? { scale: 0.9 } : undefined}
          transition={SPRING_SNAPPY}
          className={cn(
            'cta-grad ml-auto flex size-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40',
            sending && onStop && 'ring-2 ring-primary/25',
          )}
        >
          <AnimatePresence mode="wait" initial={false}>
            {sending ? (
              <motion.span
                key={onStop ? 'stop' : 'loading'}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                className="flex"
              >
                {onStop ? (
                  <Square className="size-3.5 fill-current" strokeWidth={0} />
                ) : (
                  <motion.span
                    className="size-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                  />
                )}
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
      </div>
    </form>
  );
}

export default AIChatComposer;