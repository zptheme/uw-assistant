// AnimatedModal —— 从触发点「原位长出来」的弹窗（beUI Animated Modal 的等价实现）。
// · 桌面（≥640px）：以最近一次指针按下的位置为 transform-origin，弹簧放大到居中；
// · 移动端（<640px）：变成底部弹层，可按住手柄下拉关闭；
// · 无障碍交给 Radix Dialog：焦点陷阱 / ESC / aria / 滚动锁都由它兜底。
// EXPORTS: AnimatedModal, type AnimatedModalProps
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOverlayBack } from '@/lib/overlayStack';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';
import { SPRING } from './presets';

/** 最近一次指针按下的位置（全局只记一份，弹窗打开时据此算生长原点） */
let lastPointer = { x: 0, y: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      lastPointer = { x: e.clientX, y: e.clientY };
    },
    true,
  );
}

function useNarrow(): boolean {
  const [narrow, setNarrow] = React.useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  );
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

export interface AnimatedModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** 宽屏最大宽度：sm 360 / md 512 / lg 672 */
  size?: 'sm' | 'md' | 'lg';
  showClose?: boolean;
  /** 标题行右侧的额外内容（关闭按钮之前） */
  headerExtra?: React.ReactNode;
  className?: string;
}

export function AnimatedModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
  showClose = true,
  headerExtra,
  className,
}: AnimatedModalProps) {
  const narrow = useNarrow();
  const dragControls = useDragControls();
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = React.useState<string | undefined>(undefined);
  useOverlayBack(open, () => onOpenChange(false), { block: !showClose });

  // 以指针位置相对弹窗的坐标作为 transform-origin（只在桌面端生效）
  React.useLayoutEffect(() => {
    if (!open || narrow) {
      setOrigin(undefined);
      return;
    }
    const el = contentRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = Math.min(Math.max(lastPointer.x - r.left, 0), r.width);
    const y = Math.min(Math.max(lastPointer.y - r.top, 0), r.height);
    setOrigin(`${Math.round(x)}px ${Math.round(y)}px`);
  }, [open, narrow]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-[hsl(244_47%_20%_/_0.42)] backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </DialogPrimitive.Overlay>

            <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
              <DialogPrimitive.Content asChild forceMount>
                <motion.div
                  ref={contentRef}
                  drag={narrow ? 'y' : false}
                  dragControls={dragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.55 }}
                  onDragEnd={(_, info) => {
                    if (showClose && shouldDismissSwipe(info, contentRef.current)) onOpenChange(false);
                  }}
                  style={{ transformOrigin: narrow ? undefined : origin }}
                  initial={narrow ? { opacity: 0, y: 48 } : { opacity: 0, scale: 0.86, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={narrow ? { opacity: 0, y: 48 } : { opacity: 0, scale: 0.9, y: 8 }}
                  transition={SPRING}
                  className={cn(
                    'solid-panel pointer-events-auto relative grid w-full gap-3 overflow-y-auto overscroll-contain border p-5 shadow-[var(--shadow-panel)] outline-none',
                    'max-sm:max-h-[86vh] max-sm:rounded-t-[24px] max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]',
                    'sm:max-h-[82vh] sm:rounded-[22px]',
                    size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
                    className,
                  )}
                >
                  {/* 移动端拖拽手柄（仅手柄区域触发下拉，不抢内容滚动） */}
                  <div
                    onPointerDown={(e) => startSwipeDown(e, contentRef.current, dragControls, { enabled: narrow && showClose, zone: 40 })}
                    aria-hidden
                    className="mx-auto -mt-1 flex h-8 w-full shrink-0 touch-none items-center justify-center sm:hidden"
                  >
                    <span className="h-1 w-10 rounded-full bg-muted" />
                  </div>

                  <div className="flex items-start gap-2 pr-8">
                    <div className="min-w-0 flex-1">
                      {title ? (
                        <DialogPrimitive.Title className="text-[1rem] font-semibold leading-snug text-ink">
                          {title}
                        </DialogPrimitive.Title>
                      ) : (
                        <DialogPrimitive.Title className="sr-only">弹窗</DialogPrimitive.Title>
                      )}
                      {description ? (
                        <DialogPrimitive.Description className="mt-1 text-[0.8125rem] leading-relaxed text-ink-soft">
                          {description}
                        </DialogPrimitive.Description>
                      ) : (
                        <DialogPrimitive.Description className="sr-only">弹窗内容</DialogPrimitive.Description>
                      )}
                    </div>
                    {headerExtra ? <div className="shrink-0">{headerExtra}</div> : null}
                  </div>

                  {showClose && (
                    <DialogPrimitive.Close
                      aria-label="关闭"
                      className="absolute right-3.5 top-3.5 flex size-8 items-center justify-center rounded-full bg-muted text-ink-soft transition-transform active:scale-90"
                    >
                      <X className="size-4" />
                    </DialogPrimitive.Close>
                  )}

                  {children ? <div className="min-w-0">{children}</div> : null}
                  {footer ? <div className="flex items-center justify-end gap-2 pt-1">{footer}</div> : null}
                </motion.div>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

export default AnimatedModal;