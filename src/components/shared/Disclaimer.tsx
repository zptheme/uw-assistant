// 免责声明横幅（评估与知识库等结论页面必须展示）
// EXPORTS: Disclaimer
import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

const DEFAULT_TEXT = '评估与知识库结论仅供参考，实际以保险合同和保险公司正式核保文件为准。本工具不构成任何投保建议或承诺。';

export default function Disclaimer({ children }: { children?: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-muted bg-muted/40 px-3 py-2 text-[0.8125rem] text-muted-foreground">
      <Info className="mt-0.5 size-3.5 shrink-0" />
      <p>{children ?? DEFAULT_TEXT}</p>
    </div>
  );
}
