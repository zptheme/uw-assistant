// 术语提示（TIPS）：把系统行话翻译成大白话，鼠标悬停 / 键盘回车 / 手机点按都能看。
//
// 为什么不用原生 title 属性：要等约 1 秒才弹出、手机上点不出来、长解释被压成一行看不清。
// 为什么触发器是 span 不是 button：移动端全局样式给 button / [role=button] 兜底了 44px 触摸目标，
//   会把 10px 的小徽章撑变形（与开关、复选框被撑变形是同一族问题）。
// 解释文案一律来自 `domain/glossary.ts`，组件本身不写业务文案。
// EXPORTS: TermHint, InfoTip, TipBody
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { TermTip } from '@/domain/glossary';

/** 提示卡内容：这是什么 / 怎么用 / 依据（口径） */
export function TipBody({ tip, extra }: { tip: TermTip; extra?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[0.8125rem] font-semibold">{tip.term}</div>
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{tip.what}</p>
      {tip.how ? (
        <p className="text-[0.8125rem] leading-relaxed">
          <span className="text-muted-foreground">怎么用：</span>
          {tip.how}
        </p>
      ) : null}
      {tip.rule ? <p className="text-[0.75rem] leading-4 text-muted-foreground/80">依据：{tip.rule}</p> : null}
      {extra}
    </div>
  );
}

interface HintShellProps {
  tip: TermTip;
  extra?: ReactNode;
  className?: string;
  contentClassName?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  children: ReactNode;
}

/** 悬停 / 点按共用的浮层外壳：鼠标进出有 140ms 宽限，方便把指针移到卡片里继续读 */
function HintShell({ tip, extra, className, contentClassName, side = 'top', align = 'center', children }: HintShellProps) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  const cancel = () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const show = () => {
    cancel();
    setOpen(true);
  };
  const hideSoon = () => {
    cancel();
    timer.current = window.setTimeout(() => setOpen(false), 140);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      cancel();
      setOpen((o) => !o);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span
          data-slot="term-hint"
          tabIndex={0}
          onMouseEnter={show}
          onMouseLeave={hideSoon}
          onKeyDown={onKeyDown}
          // 点按：手机上唯一入口；桌面上顺手也能把卡片钉住。
          // stopPropagation 防止把点击透给整行/整卡（列表行点击会跳详情页）。
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            show();
          }}
          className={className}
        >
          {children}
        </span>
      </PopoverAnchor>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={6}
        collisionPadding={10}
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        // 悬停打开时不要抢焦点（否则每划过一个徽章页面焦点都会跑）
        onOpenAutoFocus={(e) => e.preventDefault()}
        className={cn('solid-panel w-[17rem] max-w-[17rem] p-3', contentClassName)}
      >
        <TipBody tip={tip} extra={extra} />
      </PopoverContent>
    </Popover>
  );
}

export interface TermHintProps extends Omit<HintShellProps, 'contentClassName'> {
  /** 是否在术语下加虚线下划线（默认加，用来示意"这里有解释"） */
  underline?: boolean;
}

/** 给术语（徽章、标签、关键数字）套一层可读解释 */
export function TermHint({ tip, extra, className, side, align, underline = true, children }: TermHintProps) {
  return (
    <HintShell
      tip={tip}
      extra={extra}
      side={side}
      align={align}
      className={cn(
        'cursor-help',
        underline && 'underline decoration-dotted decoration-1 underline-offset-2 hover:decoration-solid',
        className,
      )}
    >
      {children}
    </HintShell>
  );
}

/** 章节标题旁的说明入口：ⓘ + 一句短标签 */
export function InfoTip({ tip, label, extra, className }: { tip: TermTip; label?: string; extra?: ReactNode; className?: string }) {
  return (
    <HintShell
      tip={tip}
      extra={extra}
      align="start"
      className={cn('inline-flex cursor-help items-center gap-1 text-muted-foreground transition-colors hover:text-foreground', className)}
    >
      <Info className="size-3.5 shrink-0" />
      {label ? <span className="underline decoration-dotted decoration-1 underline-offset-2">{label}</span> : null}
    </HintShell>
  );
}

export interface HintBadgeProps {
  tip: TermTip;
  extra?: ReactNode;
  variant?: 'default' | 'secondary' | 'destructive' | 'outline';
  className?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  children: ReactNode;
}

/**
 * 带解释的徽章：等级 / 意愿 / 状态 / 分数这类行话统一用它，代理人才知道"这词什么意思"。
 * ⚠️ 虚线下划线必须加在 Badge 自己身上：Badge 是 inline-flex（atomic inline），
 *    外层 span 的 text-decoration 传不进去，加在外面等于没加。
 */
export function HintBadge({ tip, extra, variant = 'outline', className, side, align, children }: HintBadgeProps) {
  return (
    <TermHint tip={tip} extra={extra} underline={false} side={side} align={align}>
      <Badge variant={variant} className={cn('underline decoration-dotted decoration-1 underline-offset-2', className)}>
        {children}
      </Badge>
    </TermHint>
  );
}
