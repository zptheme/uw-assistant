// 导出确认（P2）：客户个人信息离开本机前先让代理人确认一次，默认打码。
// 为什么默认打码：导出的 CSV/Excel 最容易随手转发给同事、发到群里、存到网盘，
// 一旦裸号发出去就收不回来；需要原始号码时在弹窗里手动关掉开关即可（有记录可查）。
// ⚠️ 不含敏感字段的导出（如统计报表）不弹窗，直接走，避免打断日常操作。
// EXPORTS: useExportGuard, ExportRequest
import { useCallback, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { detectSensitiveFields, maskRows, SENSITIVE_RULES, type MaskField } from '@/domain/masking';
import { logAction } from '@/db/repositories';

export interface ExportRequest {
  /** 待导出记录；用于探测是否含敏感字段 */
  rows: Record<string, unknown>[];
  /** 实际执行导出，收到最终记录（已按开关决定是否打码） */
  run: (rows: Record<string, unknown>[]) => void;
  /** 弹窗标题，默认「确认导出」 */
  title?: string;
  /** 导出对象的称呼，如「客户」，用于文案 */
  itemLabel?: string;
}

interface PendingExport {
  rows: Record<string, unknown>[];
  run: (rows: Record<string, unknown>[]) => void;
  fields: MaskField[];
  title: string;
  itemLabel: string;
}

export function useExportGuard(): { guard: (req: ExportRequest) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<PendingExport | null>(null);
  // 默认打码；每次打开弹窗都重置回默认，避免上一次的「关掉」被默默沿用
  const [masked, setMasked] = useState(true);

  const guard = useCallback((req: ExportRequest) => {
    const fields = detectSensitiveFields(req.rows);
    if (fields.length === 0) {
      req.run(req.rows);
      return;
    }
    setMasked(true);
    setPending({
      rows: req.rows,
      run: req.run,
      fields,
      title: req.title ?? '确认导出',
      itemLabel: req.itemLabel ?? '记录',
    });
  }, []);

  const confirm = useCallback(() => {
    if (!pending) return;
    const out = masked ? maskRows(pending.rows) : pending.rows;
    pending.run(out);
    logAction('导出', `${pending.itemLabel}导出 ${pending.rows.length} 条${masked ? '（已脱敏）' : '（含原始敏感字段）'}`);
    toast.success(`已导出 ${pending.rows.length} 条记录${masked ? '，敏感字段已打码' : ''}`);
    setPending(null);
  }, [pending, masked]);

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      onOpenChange={(v) => { if (!v) setPending(null); }}
      title={pending?.title ?? '确认导出'}
      description={
        pending
          ? `本次会导出 ${pending.rows.length} 条${pending.itemLabel}，其中包含 ${pending.fields.length} 类个人信息。导出文件请勿随意外发。`
          : ''
      }
      confirmText="导出"
      onConfirm={confirm}
    >
      {pending ? (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-4 rounded-lg border bg-muted/40 p-3">
            <div className="min-w-0">
              <div className="text-base font-medium">导出时打码（推荐）</div>
              <div className="mt-0.5 text-[0.8125rem] text-muted-foreground">
                关闭后导出的是原始号码，文件一旦外发无法收回。
              </div>
            </div>
            <Switch checked={masked} onCheckedChange={setMasked} aria-label="导出时打码" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-ink-soft">涉及的敏感字段</Label>
            <div className="space-y-1 rounded-lg border p-3 text-[0.8125rem]">
              {pending.fields.map((f) => (
                <div key={f.field} className="flex items-center justify-between gap-3">
                  <span className="text-foreground">{f.label}</span>
                  <span className="truncate text-muted-foreground">
                    {f.field} · {f.count} 条有值
                    {masked
                      ? ` · 示例 ${SENSITIVE_RULES.find((r) => r.kind === f.kind)?.sample ?? '***'}`
                      : ' · 原样导出'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmDialog>
  );

  return { guard, dialog };
}
