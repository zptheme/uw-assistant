// 小节标题：左标题 + 右「查看更多 ›」。全站小节统一走这一个出口，避免各页字号/间距漂移。
// EXPORTS: SectionHead
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SectionHeadProps {
  title: ReactNode;
  action?: { label: string; onClick: () => void };
  className?: string;
  right?: ReactNode;
}

export function SectionHead({ title, action, className, right }: SectionHeadProps) {
  return (
    <div className={cn('mb-2.5 flex items-center justify-between gap-3', className)}>
 <h2 className="t-h3 leading-none text-ink">{title}</h2>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          className="shrink-0 text-[0.8125rem] font-semibold leading-none text-primary"
        >
          {action.label} ›
        </button>
      ) : null}
      {right}
    </div>
  );
}

export default SectionHead;
