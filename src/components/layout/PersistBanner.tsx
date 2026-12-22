// 落盘状态横幅：只在「真的出问题」时出现，平时零占位
//   保护模式（读库失败 / 文件损坏）：红色实心条 —— 此时改动不会写盘，原文件不会被覆盖
//   落盘失败（权限 / 磁盘满）：淡红条 —— 改动还在内存里，可重试或另存为 .db
// 正常状态下不渲染任何东西：不能为了 0.01% 的情况天天占一条位置
// EXPORTS: PersistBanner
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CloudOff, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePersistStatus } from '@/hooks/use-persist-status';
import { exportDbBytes, persistNow } from '@/db/database';

/** 把内存里的库导出成 .db（落盘失败 / 保护模式下的自救入口） */
async function exportMemoryDb(filename: string): Promise<void> {
  const { saveBytes } = await import('@/lib/export');
  // 复制一份再交给 Blob：sql.js 的 export() 返回的是 ArrayBufferLike 视图，直接当 BlobPart 类型不通过
  await saveBytes(new Uint8Array(exportDbBytes()), filename, 'application/x-sqlite3');
}

export function PersistBanner() {
  const status = usePersistStatus();
  const navigate = useNavigate();
  const wasFailed = useRef(false);

  // 落盘失败 / 恢复成功都只提示一次（同 id 覆盖，不会刷屏）
  useEffect(() => {
    if (status.state === 'failed') {
      wasFailed.current = true;
      toast.error(`有改动没能保存到磁盘：${status.lastError ?? '未知原因'}`, {
        id: 'persist',
        duration: 15000,
      });
      return;
    }
    if (wasFailed.current && status.state === 'clean') {
      wasFailed.current = false;
      toast.success('已保存到本地数据库', { id: 'persist' });
    }
  }, [status.state, status.lastError]);

  const protectedReason = status.protection;
  if (!protectedReason && status.state !== 'failed') return null;

  if (protectedReason) {
    return (
      <div className="flex flex-wrap items-center gap-2 bg-destructive px-4 py-2 text-[0.8125rem] text-destructive-foreground">
        <AlertTriangle className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">
          数据库文件读取失败，已进入保护模式：当前显示的是空数据，且改动<b>不会写入磁盘</b>（避免覆盖原文件）。{protectedReason}
        </span>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-9"
          onClick={() => void exportMemoryDb('保鉴-保护模式导出.db')}
        >
          <Save className="size-4" /> 导出当前数据
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-9"
          onClick={() => navigate('/settings?tab=data')}
        >
          去设置处理
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-[0.8125rem] text-destructive">
      <CloudOff className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        有改动尚未保存到磁盘{status.lastError ? `：${status.lastError}` : ''}。可重试或先导出一份 .db 备份。
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9"
        onClick={() => void persistNow()}
      >
        <Save className="size-4" /> 重试保存
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9"
        onClick={() => void exportMemoryDb('保鉴-未保存改动.db')}
      >
        另存为 .db
      </Button>
    </div>
  );
}
