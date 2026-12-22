// AnimatedText —— 两种文字动效（beUI Animated Text 等价实现）：
// 1) SwapText：一枚文字位在多个短语间上下交替（悬停 / 点按切换，用于标签、副标题）；
// 2) BlurHighlight：整段文字分段从模糊渐清（进入视口时依次显影，用于说明段落）。
// EXPORTS: SwapText, BlurHighlight
import * as React from 'react';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import { cn } from '@/lib/utils';
import { EASE_OUT } from './presets';

export interface SwapTextProps {
  items: string[];
  className?: string;
  /** 自动轮播间隔（毫秒）；不传则只在悬停 / 点按时切换 */
  interval?: number;
}

export function SwapText({ items, className, interval }: SwapTextProps) {
  const [idx, setIdx] = React.useState(0);
  const list = items.length ? items : [''];

  React.useEffect(() => {
    if (!interval || list.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % list.length), interval);
    return () => window.clearInterval(t);
  }, [interval, list.length]);

  const next = () => setIdx((i) => (i + 1) % list.length);

  return (
    <span
      className={cn('relative inline-flex h-[1.5em] items-center overflow-hidden align-bottom', className)}
      onPointerEnter={next}
      onClick={next}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={idx}
          initial={{ y: '100%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-100%', opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          className="inline-block whitespace-nowrap"
        >
          {list[idx]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export interface BlurHighlightProps {
  text: string;
  className?: string;
  /** 每段显影间隔（秒） */
  stagger?: number;
  /** 只播一次（默认 true） */
  once?: boolean;
}

/** 中文按标点切段，英文按空格切词；标点跟随前一段，不单独成段 */
function chunksOf(text: string): string[] {
  const parts = text.split(/(?<=[，。；：、！？,.;:!?])|\s+/).filter(Boolean);
  return parts.length ? parts : [text];
}

export function BlurHighlight({ text, className, stagger = 0.035, once = true }: BlurHighlightProps) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once, margin: '-8% 0px' });
  const chunks = React.useMemo(() => chunksOf(text), [text]);

  return (
    <span ref={ref} className={cn('inline', className)}>
      {chunks.map((c, i) => (
        <motion.span
          key={`${i}-${c}`}
          initial={{ opacity: 0, filter: 'blur(5px)' }}
          animate={inView ? { opacity: 1, filter: 'blur(0px)' } : { opacity: 0, filter: 'blur(5px)' }}
          transition={{ duration: 0.42, ease: EASE_OUT, delay: i * stagger }}
          className="inline"
        >
          {c}
        </motion.span>
      ))}
    </span>
  );
}