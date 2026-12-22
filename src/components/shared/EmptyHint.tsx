// 紧凑空状态。项目有两套空态，按「空态占据的空间」选择，不要凭感觉挑：
//
//   ui/empty.tsx（Empty）   大块空态    整页 / 整张卡片没有数据时
//                                      border-dashed + p-6 lg:p-12，可带图标、标题、描述、行动按钮
//   shared/EmptyHint        紧凑空态    卡片内的列表为空、或一行提示性文案
//                                      无边框，只有一行 text-base muted
//
// 用 Empty 时必须用 <CardContent className="p-0"> 包裹：Empty 自带 p-6 lg:p-12，
// 再叠 CardContent 默认的 p-6 pt-0 会让留白翻倍。
//
// 替换各处手写的 `py-N text-center text-base text-muted-foreground` div。
// 空态统一带「小保面孔」（方向 D，静态小号），与加载页 / 渐变头吉祥物同源；
// 传 face={false} 可关掉（极紧凑内联场合）。app 层的 Mascot 只依赖 lib/utils，不成环。
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Mascot } from '@/components/app/Mascot';
import { cn } from '@/lib/utils';

export interface EmptyHintProps {
  children: ReactNode;
  /** 可选图标，渲染在文案上方（与面孔二选一，传图标则不显示面孔） */
  icon?: LucideIcon;
  /** 是否显示小保面孔，默认 true */
  face?: boolean;
  /** 紧凑模式：更小的面孔 + 更窄内边距，适合卡片内一行空态 */
  dense?: boolean;
  className?: string;
}

export function EmptyHint({ children, icon: Icon, face = true, dense, className }: EmptyHintProps) {
  return (
    <div
      className={cn(dense ? 'py-2.5 text-center text-[0.8125rem] leading-relaxed text-ink-faint' : 'py-8 text-center text-base text-muted-foreground', className)}
    >
      {Icon ? <Icon className={cn('mx-auto text-muted-foreground/60', dense ? 'mb-1 size-4' : 'mb-2 size-6')} /> : null}
      {!Icon && face ? <Mascot small still size={dense ? 30 : 44} className={cn('mx-auto', dense ? 'mb-1' : 'mb-2')} /> : null}
      <p>{children}</p>
    </div>
  );
}

export default EmptyHint;
