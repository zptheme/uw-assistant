// 表单弹窗：收敛各列表页「新增/编辑」弹窗的重复骨架
// （Dialog + DialogContent + DialogHeader/DialogTitle + form + DialogFooter 取消/提交按钮）。
// 只负责外壳，表单字段由 children 传入。
import type { FormEvent, ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useOverlayBack } from '@/lib/overlayStack';

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** 传 react-hook-form 的 handleSubmit(onSubmit) */
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  /** 提交中（用于禁用按钮），对应 react-hook-form 的 isSubmitting */
  submitting?: boolean;
  submitText?: string;
  cancelText?: string;
  /**
   * 只读模式：不渲染提交按钮，取消按钮退化为「关闭」。
   * 用于「只看不改」的弹窗（如疑似重复档案列表），避免出现空文案的提交按钮。
   */
  readOnly?: boolean;
  /** DialogContent 的额外类名（如需要更高弹窗或滚动区域） */
  className?: string;
  children: ReactNode;
}

export function FormDialog({
  open,
  onOpenChange,
  title,
  onSubmit,
  submitting = false,
  submitText = '保存',
  cancelText = '取消',
  readOnly = false,
  className,
  children,
}: FormDialogProps) {
  // 提交中禁止返回关闭，避免中途打断保存
  useOverlayBack(open, () => onOpenChange(false), { block: submitting });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={className}
        onRequestClose={() => onOpenChange(false)}
        swipeEnabled={!submitting}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {children}
          <DialogFooter>
            <Button type="button" variant={readOnly ? 'default' : 'outline'} onClick={() => onOpenChange(false)}>
              {readOnly ? '关闭' : cancelText}
            </Button>
            {readOnly ? null : (
              <Button type="submit" disabled={submitting}>
                {submitText}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default FormDialog;
