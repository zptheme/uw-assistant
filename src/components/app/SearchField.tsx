// 浮动搜索卡：压在渐变头下沿，是「首页第一动作」的视觉锚点（参考图的层次来源）。
// EXPORTS: SearchField
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SearchFieldProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  /** 右侧动作文案，不传则只显示输入框 */
  actionLabel?: string;
  className?: string;
}

export function SearchField({ value, onChange, onSubmit, placeholder, actionLabel, className }: SearchFieldProps) {
  return (
    <div className={cn('app-search', className)}>
      <Search className="size-[17px] shrink-0 text-primary" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSubmit?.();
          }
        }}
        placeholder={placeholder}
        enterKeyHint="search"
      />
      {actionLabel ? (
        <button
          type="button"
          onClick={onSubmit}
          className="h-9 shrink-0 rounded-full bg-primary px-4 text-[0.8125rem] font-medium leading-none text-primary-foreground"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export default SearchField;
