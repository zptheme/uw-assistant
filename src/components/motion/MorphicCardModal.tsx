// MorphicCardModal —— 卡片与全屏弹窗之间的「形变」过渡（beUI Morphic Card Modal 等价实现）。
// 收起态是一张普通卡片；点击后同一 layoutId 的浮层从卡片位置长成弹窗，关闭时再缩回卡片。
// 打开时锁定页面滚动、支持 ESC 关闭。
// EXPORTS: MorphicCardModal, type MorphicCardModalProps
import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SPRING } from './presets';

export interface MorphicCardModalProps {
  layoutId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 卡片形态 */
  card: React.ReactNode;
  /** 展开后的内容；close 可在内部按钮里调用 */
  children: (close: () => void) => React.ReactNode;
  cardClassName?: string;
  modalClassName?: string;
  ariaLabel?: string;
}

export function MorphicCardModal({
  layoutId,
  open,
  onOpenChange,
  card,
  children,
  cardClassName,
  modalClassName,
  ariaLabel,
}: MorphicCardModalProps) {
  const close = React.useCallback(() => onOpenChange(false), [onOpenChange]);

  React.useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange]);

  return (
    <>
      {!open && (
        <motion.div
          layoutId={layoutId}
          transition={SPRING}
          role="button"
          tabIndex={0}
          onClick={() => onOpenChange(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenChange(true);
            }
          }}
          className={cn('cursor-pointer outline-none', cardClassName)}
        >
          {card}
        </motion.div>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabel ?? '详情'}
              >
                <motion.div
                  className="absolute inset-0 bg-[hsl(244_47%_20%_/_0.42)] backdrop-blur-[2px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={close}
                />
                <motion.div
                  layoutId={layoutId}
                  transition={SPRING}
                  className={cn(
                    'solid-panel relative max-h-[86vh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-[22px] border p-5 shadow-[var(--shadow-panel)]',
                    modalClassName,
                  )}
                >
                  <button
                    type="button"
                    aria-label="关闭"
                    onClick={close}
                    className="absolute right-3.5 top-3.5 z-10 flex size-8 items-center justify-center rounded-full bg-muted text-ink-soft transition-transform active:scale-90"
                  >
                    <X className="size-4" />
                  </button>
                  {children(close)}
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

export default MorphicCardModal;