// 表单字段容器：标签 + 必填标记 + 错误/提示
// EXPORTS: FormItem
import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';

export interface FormItemProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}

export default function FormItem({ label, required, error, hint, children, className }: FormItemProps) {
  return (
    <div className={`space-y-1.5 ${className ?? ''}`}>
      <Label className={error ? 'text-destructive' : undefined}>
        {label}
        {required ? <span className="ml-0.5 text-destructive">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-[0.8125rem] text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-[0.8125rem] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
