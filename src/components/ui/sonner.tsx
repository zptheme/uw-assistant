'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  InfoIcon,
  Loader2Icon,
  XIcon,
} from 'lucide-react';
import { useThemeMode } from '@/lib/theme';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster({ className, style, icons, ...props }: ToasterProps) {
  // 主题存 SQLite（不走 next-themes）；toast 跟实际明暗走，保证玻璃底色可读
  const { resolved } = useThemeMode();

  return (
    <Sonner
      theme={resolved as ToasterProps['theme']}
      className={cn('toaster group', className)}
      position="bottom-center"
      /* ⚠️ offset 必须传「对象」：传单值（字符串/数字）时 sonner 会把同一个值塞给
         top/right/bottom/left 四个方向。移动端媒体查询下底栏位置的定位是
         `left: var(--mobile-offset-left); right: var(--mobile-offset-right)`，
         于是一个竖直方向的值被当成左右边距，toast 宽度算成 `100% - left*2` 直接变负 → 整条贴在屏幕左侧。
         对象形式下未指定的方向走 sonner 默认值（桌面 24px / 移动 16px），互不污染。

         位置改为底部：页面顶部现在是渐变头（标题/吉祥物），top-center 的 toast 会盖住标题；
         底部同时避开浮动导航（6rem 起）。 */
      offset={{ bottom: '1.5rem' }}
      mobileOffset={{
        top: 'calc(4rem + env(safe-area-inset-top))',
        bottom: 'calc(6rem + env(safe-area-inset-bottom))',
        /* 左右取同一个值：sonner 用 left 计算 toast 宽度，左右不等会让宽度算错 */
        left: 'max(0.75rem, env(safe-area-inset-left), env(safe-area-inset-right))',
        right: 'max(0.75rem, env(safe-area-inset-left), env(safe-area-inset-right))',
      }}
      gap={8}
      richColors
      toastOptions={{
        /* 玻璃拟态底色必须从 --popover 派生：写死白色的话，暗色主题下是
           「浅色文字 + 白玻璃」直接不可读（--normal-text 是 popover-foreground） */
        style: {
          borderRadius: 28,
          background: 'linear-gradient(135deg, color-mix(in oklab, var(--popover) 78%, transparent), color-mix(in oklab, var(--popover) 60%, transparent))',
          backdropFilter: 'saturate(200%) blur(30px)',
          WebkitBackdropFilter: 'saturate(200%) blur(30px)',
          boxShadow: '0 12px 40px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -1px 0 rgba(0,0,0,0.04)',
          border: '0.5px solid color-mix(in oklab, var(--border) 70%, transparent)',
          fontSize: 13,
          maxWidth: 'min(92vw, 560px)',
          /* 胶囊按内容自适应宽度，并在 toaster 容器内水平居中。
             必须自己锁一次左右（sonner 只在移动端给 toast 设 left/right，桌面端没设），
             否则固定宽度容器里的绝对定位元素会贴左边缘 */
          width: 'fit-content',
          left: 0,
          right: 0,
          marginLeft: 'auto',
          marginRight: 'auto',
          textAlign: 'center',
          padding: '10px 24px',
        },
        // Toast 里的操作按钮（如「去设置」）统一成品牌胶囊，避免 sonner 默认的深色方块
        actionButtonStyle: {
          borderRadius: 999,
          background: 'var(--primary)',
          color: 'var(--primary-foreground)',
          height: 30,
          padding: '0 12px',
          fontWeight: 600,
        },
      }}
      icons={{
        success: (
          <CircleCheckIcon
            fill="currentColor"
            className="size-4 text-success [&>:not(circle)]:stroke-(--normal-bg)"
          />
        ),
        info: (
          <InfoIcon
            fill="currentColor"
            className="size-4 text-info [&>:not(circle)]:stroke-(--normal-bg)"
          />
        ),
        warning: (
          <CircleAlertIcon
            fill="currentColor"
            className="size-4 text-warning [&>:not(circle)]:stroke-(--normal-bg)"
          />
        ),
        error: (
          <CircleXIcon
            fill="currentColor"
            className="size-4 text-destructive [&>:not(circle)]:stroke-(--normal-bg)"
          />
        ),
        close: <XIcon className="size-4 text-accent-foreground" />,
        loading: <Loader2Icon className="size-4 animate-spin text-primary" />,
        ...icons,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
          ...style,
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
