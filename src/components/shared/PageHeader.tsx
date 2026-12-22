// 页头：面包屑（可选）+ 标题 + 描述 + 操作区
// sticky 模式：列表/详情页开启后，滚动时页头吸附顶部（桌面端）；背景不透明，符合
// 「菜单/面包屑/页头类浮层不透明」的全局约束。默认非 sticky，现有调用不受影响。
// EXPORTS: PageHeader
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** 可选：面包屑（如「客户管理 / 客户列表」），桌面端显示在标题上方 */
  breadcrumb?: ReactNode;
  /** 可选：开启后页头滚动吸附（sticky top-0），仅桌面端生效，移动端由 MobileTopBar 承担 */
  sticky?: boolean;
}

export default function PageHeader({ title, description, actions, breadcrumb, sticky }: PageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-5 flex flex-wrap items-start justify-between gap-3',
        sticky && 'lg:sticky lg:top-0 lg:z-20 lg:-mx-8 lg:mb-0 lg:border-b lg:bg-background lg:px-8 lg:py-4',
      )}
    >
      <div className="min-w-0">
        {breadcrumb ? (
          <div className="mb-1 flex min-w-0 items-center gap-1 text-[0.8125rem] text-muted-foreground">{breadcrumb}</div>
        ) : null}
        <h1 className="text-xl font-semibold tracking-tight lg:text-2xl">{title}</h1>
        {description ? <p className="mt-1 text-base text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className={cn('flex w-full shrink-0 flex-wrap items-center gap-2 lg:w-auto', sticky && 'lg:pt-2')}>{actions}</div> : null}
    </div>
  );
}
