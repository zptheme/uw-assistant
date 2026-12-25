// 健康告知补全清单：把「还缺哪些关键告知」变成可勾选、可带走的交付物。
//
// 之前只是只读展示 —— 代理人对着屏幕念一遍，回头看还得自己记。
// 现在：① 逐项勾选（跟客户电话核对时用，纯本地状态，不写库）；
//       ② 一键复制 / 分享微信，把清单直接发给客户；
//       ③ 缺项按「关键 → 一般」排序，关键项带红标。
// EXPORTS: default DisclosureChecklist
import { useMemo, useState } from 'react';
import { CheckCircle2, Copy, ListChecks } from 'lucide-react';
import type { DisclosureItem } from '@/domain/disclosure';
import { maskName } from '@/domain/masking';
import { Button } from '@/components/ui/button';
import { IcWechat } from '@/components/icons';
import { ChecklistFlow } from '@/components/motion';
import { buildShareText, shareWithToast } from '@/lib/share';
import { copyWithToast } from '@/lib/clipboard';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';

interface Props {
  items: DisclosureItem[];
  applicantName?: string;
  diseaseName?: string;
  /** 客户姓名是否打码（列表/导出默认打码，这里跟随全局设置） */
  maskNames?: boolean;
}

export default function DisclosureChecklist({ items, applicantName = '', diseaseName = '', maskNames = false }: Props) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const missing = useMemo(
    () => items.filter((i) => !i.filled).sort((a, b) => Number(b.critical) - Number(a.critical)),
    [items],
  );
  const critical = missing.filter((i) => i.critical);

  const toggle = (key: string) => {
    haptic();
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const buildText = () => {
    const who = maskNames ? maskName(applicantName) : applicantName;
    const lines: string[] = [];
    lines.push(`【健康告知补全清单】${who ? `${who} · ` : ''}${diseaseName || '相关疾病'}`);
    if (missing.length === 0) {
      lines.push('关键告知项已覆盖，可进入评估并提交投保申请。');
    } else {
      lines.push(`仍缺 ${missing.length} 项（其中关键 ${critical.length} 项），补齐后评估结论更可靠：`);
      missing.forEach((i, n) => {
        lines.push(`${n + 1}. ${i.critical ? '【关键】' : ''}${i.label} —— ${i.hint}`);
      });
    }
    const filled = items.filter((i) => i.filled);
    if (filled.length > 0) {
      lines.push('', `已具备：${filled.map((i) => i.label).join('、')}`);
    }
    lines.push('', '以上是投保前的健康告知自查清单，最终核保结论以保险公司审核为准。');
    return lines.join('\n');
  };

  return (
    <section className="m-card p-5">
      <div className="mb-2 flex items-center gap-2">
        <ListChecks className="size-4 text-primary" />
        <h2 className="t-h3 text-ink">健康告知补全</h2>
        <span className={cn(
          'ml-auto rounded-full px-2 py-0.5 text-[12px] font-semibold',
          missing.length === 0 ? 'bg-success-soft text-success' : critical.length > 0 ? 'bg-danger-soft text-destructive' : 'bg-warning-soft text-warning',
        )}>
          {missing.length === 0 ? '已完整' : `待补 ${missing.length} 项`}
        </span>
      </div>

      {missing.length === 0 ? (
        <p className="flex items-center gap-1.5 py-1 text-[13px] text-ink-soft">
          <CheckCircle2 className="size-3.5 text-success" /> 关键告知项已覆盖，评估结论更可靠。
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-[12px] leading-relaxed text-ink-faint">与客户逐项核对，勾选即记为已确认；补全后重新评估，结论会更贴近真实核保口径。</p>
          <ChecklistFlow
            heading="逐项核对"
            entries={missing.map((i) => ({
              key: i.key,
              title: i.label,
              hint: i.hint,
              critical: i.critical,
              checked: checked.has(i.key),
            }))}
            onToggle={toggle}
            doneText="已逐项核对完毕，可复制清单发给客户补齐资料"
            footer={(
              <div className="flex flex-wrap justify-end gap-1.5">
                <Button size="sm" variant="outline" className="h-9 rounded-full" onClick={() => void copyWithToast(buildText(), '清单已复制')}>
                  <Copy className="size-3.5" /> 复制清单
                </Button>
                <Button size="sm" className="h-9 rounded-full" onClick={() => void shareWithToast(
                  buildShareText('健康告知补全清单', [['清单', buildText()]], '以上为投保前自查清单，正式结论以保险公司为准。'),
                  '告知补全清单',
                )}>
                  <IcWechat size={15} /> 分享微信
                </Button>
              </div>
            )}
          />
        </div>
      )}
    </section>
  );
}