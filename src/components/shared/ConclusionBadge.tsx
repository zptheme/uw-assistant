// 核保结论徽章：五档 + 人工兜底，色阶与结论语义一一对应（全站唯一出口，别在页面里散写色值）。
// 前缀「档位盘」符号（方向 C）承担「结论停在哪一档」的信息，文字仍是主标识。
// EXPORTS: ConclusionBadge（色阶工具见 conclusionTone.ts，符号见 ConclusionDial.tsx）
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { conclusionToneClass } from './conclusionTone';
import { ConclusionDial } from './ConclusionDial';
import { CONCLUSION_META, type UwConclusion } from '@/data/types';

export function ConclusionBadge({ conclusion, className }: { conclusion: UwConclusion; className?: string }) {
  const meta = CONCLUSION_META[conclusion];
  return (
    <Badge
      variant="outline"
      className={cn('shrink-0 gap-1 pl-2 pr-2.5', conclusionToneClass(conclusion), className)}
    >
      <ConclusionDial level={meta.level} compact />
      {meta.label}
    </Badge>
  );
}
