// 筛选工具条：收敛各列表页重复的容器，统一字号与移动端排版。
//
// 字号：按钮 / 输入框 / 下拉框**全部统一 `text-[0.8125rem]`（11px）**，PC 与移动端同一档——
// 与右上角按钮、翻页条也一致，不单独给下拉降档（降档反而看起来不统一）。
// 下拉额外补 `font-medium`，与按钮字重一致，避免细体中文在视觉上显虚。
// 必须用后代选择器强制覆盖——Button/Input/NativeSelect 自带字号，容器上的字号盖不住它们。
// 移动端同理：`tailwind-theme.css` 里对 `[data-slot='filter-bar']` 的 input/select
// 有 !important 豁免，否则会被 16px 防缩放规则顶掉。
//
// 移动端排版：下拉/输入框给 `min-width: 50%`，窄屏自然排成两列且左右等宽，
// 不会挤出参差不齐的一行；sm 以上恢复页面写死的固定宽度（min-w-0 不生效）。
//
// 页面内**不放搜索框**：搜索统一走顶栏与侧边栏的全局搜索（Ctrl+K）。
// 全局搜索带过来的关键词通过 `keyword` 只读展示，一键 `onClearKeyword` 清除。
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface FilterBarProps {
  children: ReactNode;
  className?: string;
  /** 全局搜索带过来的关键词（只读展示）；为空则不显示 */
  keyword?: string;
  /** 清除关键词：通常是把本地关键词清空并跳回不带 ?q= 的路由 */
  onClearKeyword?: () => void;
  /** 吸顶：长列表滚动时筛选条钉在顶部导航正下方（main 是滚动容器，top-0 即导航下缘）。
   *  话术/素材等内容多的列表页开启，短列表页不必开。 */
  sticky?: boolean;
}

export function FilterBar({ children, className, keyword, onClearKeyword, sticky = false }: FilterBarProps) {
  const kw = keyword?.trim() ?? '';
  return (
    <Card
      data-slot="filter-bar"
      className={cn(
        'mb-4 text-[0.8125rem]',
        sticky && 'sticky top-0 z-10 shadow-[var(--shadow-panel)]',
        '[&_button]:text-[0.8125rem] [&_input]:text-[0.8125rem]',
        '[&_select]:text-[0.8125rem] [&_select]:font-medium [&_select]:leading-none',
        className,
      )}
    >
      <CardContent className="flex flex-wrap items-center gap-2 p-3">
        {kw ? (
          <span className="inline-flex h-9 min-w-0 items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 text-[0.8125rem] text-primary">
            <span className="max-w-[45vw] truncate lg:max-w-[18rem]">搜索「{kw}」</span>
            <button
              type="button"
              onClick={onClearKeyword}
              aria-label="清除搜索关键词"
              title="清除搜索关键词"
              className="-mr-0.5 flex size-5 shrink-0 items-center justify-center rounded text-primary/70 hover:bg-primary/15 hover:text-primary"
            >
              <X className="size-3.5" />
            </button>
          </span>
        ) : null}
        {/* grow：让子元素里的 ml-auto 能把统计、批量操作推到行尾（提醒中心等页需要） */}
        <div className="flex min-w-0 grow flex-wrap items-center gap-2 [&_input]:min-w-[calc(50%-0.25rem)] [&_select]:min-w-[calc(50%-0.25rem)] lg:[&_input]:min-w-0 lg:[&_select]:min-w-0">
          {children}
        </div>
      </CardContent>
    </Card>
  );
}

export default FilterBar;
