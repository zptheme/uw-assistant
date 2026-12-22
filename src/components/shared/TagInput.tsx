// 标签输入组件：输入后回车/逗号添加，可删除
// EXPORTS: TagInput
import { useState } from 'react';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
}

export default function TagInput({ value, onChange, placeholder, suggestions }: TagInputProps) {
  const [text, setText] = useState('');

  const addTag = (raw: string) => {
    const tag = raw.trim().replace(/[,，]$/, '');
    if (!tag) return;
    if (!value.includes(tag)) onChange([...value, tag]);
    setText('');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((tag) => (
          <Badge key={tag} variant="secondary" className="gap-1 pr-1">
            {tag}
            <button
              type="button"
              aria-label={`删除标签 ${tag}`}
              className="rounded-full p-0.5 hover:bg-muted"
              onClick={() => onChange(value.filter((t) => t !== tag))}
            >
              <X className="size-3" />
            </button>
          </Badge>
        ))}
        <Input
          value={text}
          className="h-7 w-40 flex-1 text-[0.8125rem]"
          placeholder={placeholder ?? '输入标签后回车'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag(text);
            } else if (e.key === 'Backspace' && text === '' && value.length > 0) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => {
            if (text.trim()) addTag(text);
          }}
        />
      </div>
      {suggestions && suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {suggestions
            .filter((s) => !value.includes(s))
            .map((s) => (
              <button
                key={s}
                type="button"
                className="rounded-full border border-dashed px-2 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                onClick={() => addTag(s)}
              >
                + {s}
              </button>
            ))}
        </div>
      ) : null}
    </div>
  );
}
