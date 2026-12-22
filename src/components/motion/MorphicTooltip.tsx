// MorphicTooltip —— 同一块气泡在多个触发器之间滑动形变（beUI Morphic Tooltip 等价实现）。
// 用法：<MorphTipGroup> 包住一组 <MorphTip tip="说明">…</MorphTip>。
// 气泡只挂一个 DOM 节点：在触发器之间切换时气泡本体平移过去，而不是销毁重建。
// 触屏没有 hover：用点按 / 聚焦也能唤出（MorphTip 自身可聚焦）。
// EXPORTS: MorphTipGroup, MorphTip, type MorphTipProps
import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { SPRING } from './presets';

interface TipState {
  content: React.ReactNode;
  left: number;
  top: number;
}

interface TipCtx {
  show: (content: React.ReactNode, el: HTMLElement) => void;
  hide: () => void;
}

const Ctx = React.createContext<TipCtx | null>(null);

export function MorphTipGroup({ children }: { children: React.ReactNode }) {
  const [tip, setTip] = React.useState<TipState | null>(null);

  const show = React.useCallback((content: React.ReactNode, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ content, left: r.left + r.width / 2, top: r.top - 8 });
  }, []);
  const hide = React.useCallback(() => setTip(null), []);

  // 页面滚动 / 尺寸变化时旧坐标失效，直接收起
  React.useEffect(() => {
    if (!tip) return;
    const clear = () => setTip(null);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
    };
  }, [tip]);

  const ctx = React.useMemo(() => ({ show, hide }), [show, hide]);

  return (
    <Ctx.Provider value={ctx}>
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {tip && (
              <motion.div
                key="morph-tip"
                initial={{ opacity: 0, scale: 0.9, left: tip.left, top: tip.top }}
                animate={{ opacity: 1, scale: 1, left: tip.left, top: tip.top }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={SPRING}
                style={{ position: 'fixed', x: '-50%', y: '-100%', zIndex: 95 }}
                className="pointer-events-none max-w-[240px] rounded-lg bg-ink px-2.5 py-1.5 text-[0.6875rem] leading-snug text-white shadow-[var(--shadow-panel)]"
              >
                {tip.content}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </Ctx.Provider>
  );
}

export interface MorphTipProps {
  tip: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function MorphTip({ tip, children, className }: MorphTipProps) {
  const ctx = React.useContext(Ctx);
  const ref = React.useRef<HTMLSpanElement>(null);
  if (!ctx) return <>{children}</>;

  const open = () => {
    if (ref.current) ctx.show(tip, ref.current);
  };
  const close = () => ctx.hide();

  return (
    <span
      ref={ref}
      tabIndex={0}
      onPointerEnter={open}
      onPointerLeave={close}
      onFocus={open}
      onBlur={close}
      onClick={(e) => {
        // 触屏点按：显示后阻止冒泡，避免顺带触发卡片点击
        e.stopPropagation();
        open();
      }}
      className={cn('inline-flex outline-none', className)}
    >
      {children}
    </span>
  );
}

export default MorphTip;