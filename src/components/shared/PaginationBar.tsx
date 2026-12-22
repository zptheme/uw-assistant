// 分页控件：页码组 + 首页/末页 + 跳页 + 每页条数
// EXPORTS: PaginationBar
import { useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  /** 传入后显示"每页 N 条"选择器 */
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
}

/** 生成页码序列：首尾固定，当前页前后各 1 页，间断用省略号 */
function pageItems(page: number, pages: number): Array<number | '…'> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set(
    [1, 2, pages - 1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages),
  );
  const arr = [...set].sort((a, b) => a - b);
  const out: Array<number | '…'> = [];
  let prev = 0;
  for (const p of arr) {
    if (prev && p - prev > 1) out.push('…');
    out.push(p);
    prev = p;
  }
  return out;
}

export default function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50, 100],
}: PaginationBarProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const [jump, setJump] = useState('');

  // 单页且无可调条数时，不占布局
  if (pages <= 1 && !onPageSizeChange) return null;

  const go = (p: number) => {
    const target = Math.min(pages, Math.max(1, p));
    onPageChange(target);
  };
  const submitJump = () => {
    const n = Number(jump);
    if (Number.isFinite(n) && n >= 1) go(Math.floor(n));
    setJump('');
  };

  return (
    // 响应式：窄屏两行——上行条数与每页数，下行只留上一页/下一页（页码与跳页在 sm 以上才出现，
    // 否则 7 个页码按钮 + 输入框会把 375px 宽的屏挤成三行）
    <div data-slot="pagination" className="flex flex-col gap-2 border-t pt-3 text-[0.8125rem] text-muted-foreground lg:flex-row lg:items-center lg:justify-between lg:gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span className="whitespace-nowrap">
          第 {page} / {pages} 页 · 共 {total.toLocaleString('zh-CN')} 条
        </span>
        {onPageSizeChange ? (
          <label className="flex items-center gap-1.5">
            每页
            <NativeSelect
              className="h-9 w-20 text-[0.8125rem]"
              value={String(pageSize)}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="每页条数"
            >
              {pageSizeOptions.map((n) => (
                <option key={n} value={n}>{n} 条</option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="outline" size="icon" className="hidden h-9 w-9 lg:inline-flex" disabled={page <= 1} onClick={() => go(1)} aria-label="第一页">
          <ChevronsLeft className="size-4" />
        </Button>
        <Button type="button" variant="outline" size="icon" className="h-9 w-9" disabled={page <= 1} onClick={() => go(page - 1)} aria-label="上一页">
          <ChevronLeft className="size-4" />
        </Button>

        <div className="hidden lg:flex lg:items-center lg:gap-1">
          {pageItems(page, pages).map((item, i) =>
            item === '…' ? (
              <span key={`e${i}`} className="px-1 text-muted-foreground">…</span>
            ) : (
              <Button
                key={item}
                type="button"
                variant={item === page ? 'default' : 'outline'}
                size="icon"
                className="h-9 w-9 text-[0.8125rem]"
                onClick={() => go(item)}
                aria-current={item === page ? 'page' : undefined}
                aria-label={`第 ${item} 页`}
              >
                {item}
              </Button>
            ),
          )}
        </div>

        <Button type="button" variant="outline" size="icon" className="h-9 w-9" disabled={page >= pages} onClick={() => go(page + 1)} aria-label="下一页">
          <ChevronRight className="size-4" />
        </Button>
        <Button type="button" variant="outline" size="icon" className="hidden h-9 w-9 lg:inline-flex" disabled={page >= pages} onClick={() => go(pages)} aria-label="最后一页">
          <ChevronsRight className="size-4" />
        </Button>

        <div className="ml-1 hidden items-center gap-1 lg:flex">
          <Input
            className="h-9 w-14 px-1 text-center text-[0.8125rem]"
            placeholder={`${page}`}
            value={jump}
            onChange={(e) => setJump(e.target.value.replace(/[^0-9]/g, ''))}
            onKeyDown={(e) => { if (e.key === 'Enter') submitJump(); }}
            aria-label="跳转页码"
          />
          <Button type="button" variant="outline" size="default" className="text-[0.8125rem]" onClick={submitJump}>跳转</Button>
        </div>
      </div>
    </div>
  );
}
