// FlipCard —— 3D 翻转卡（beUI Flip Card 等价实现）：正面 → 点击 → 翻到背面，再点翻回。
// 也支持受控（传 flipped）或仅通过 onFlipChange 感知翻转，便于外部做「翻到背面就执行」。
// 卡片两面都只放展示内容（整张卡是一个 button）。
// EXPORTS: FlipCard, type FlipCardProps
import * as React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface FlipCardProps {
  front: React.ReactNode;
  back: React.ReactNode;
  /** 受控翻转状态 */
  flipped?: boolean;
  defaultFlipped?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  className?: string;
  frontClassName?: string;
  backClassName?: string;
  ariaLabel?: string;
}

export function FlipCard({
  front,
  back,
  flipped,
  defaultFlipped = false,
  onFlipChange,
  className,
  frontClassName,
  backClassName,
  ariaLabel,
}: FlipCardProps) {
  const [inner, setInner] = React.useState(defaultFlipped);
  const isFlipped = flipped ?? inner;

  const toggle = () => {
    const next = !isFlipped;
    if (flipped === undefined) setInner(next);
    onFlipChange?.(next);
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={isFlipped}
      onClick={toggle}
      className={cn('group block w-full [perspective:1200px] focus-visible:outline-none', className)}
    >
      <motion.div
        className="relative h-full w-full [transform-style:preserve-3d]"
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
      >
        <div className={cn('h-full w-full [backface-visibility:hidden]', frontClassName)}>{front}</div>
        <div
          className={cn(
            'absolute inset-0 h-full w-full [backface-visibility:hidden] [transform:rotateY(180deg)]',
            backClassName,
          )}
        >
          {back}
        </div>
      </motion.div>
    </button>
  );
}

export default FlipCard;