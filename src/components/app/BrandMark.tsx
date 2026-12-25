// 保鉴品牌标识：渐变圆角方底 + 「小保」机器人头（星标天线 + 深色面罩 + 蓝眼），
// 与 Android 桌面图标 / 启动页 / 桌面图标同源。纯 SVG，使用唯一渐变 id，可多处同时渲染。
// EXPORTS: BrandMark, type BrandMarkProps
import { useId } from 'react';
import { cn } from '@/lib/utils';

export interface BrandMarkProps {
  size?: number;
  className?: string;
  /** 是否带柔和投影（启动页/大尺寸展示用） */
  glow?: boolean;
}

export function BrandMark({ size = 32, className, glow }: BrandMarkProps) {
  const raw = useId();
  const uid = raw.replace(/[^a-zA-Z0-9]/g, '');
  const bg = `bm-bg-${uid}`;
  const head = `bm-head-${uid}`;
  const pulse = `bm-pulse-${uid}`;
  return (
    <span
      className={cn('brand-mark', glow && 'brand-mark-glow', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 120 120" width="100%" height="100%" focusable="false">
        <defs>
          <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="hsl(232 100% 64%)" />
            <stop offset="0.52" stopColor="hsl(255 92% 66%)" />
            <stop offset="1" stopColor="hsl(277 100% 68%)" />
          </linearGradient>
          <linearGradient id={head} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="hsl(0 0% 100%)" />
            <stop offset="1" stopColor="hsl(248 100% 95%)" />
          </linearGradient>
          <linearGradient id={pulse} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="hsl(235 100% 62%)" />
            <stop offset="1" stopColor="hsl(270 95% 64%)" />
          </linearGradient>
        </defs>

        {/* 渐变底 + 柔光装饰 */}
        <rect x="4" y="4" width="112" height="112" rx="28" fill={`url(#${bg})`} />
        <circle cx="34" cy="28" r="42" fill="hsl(0 0% 100%)" opacity="0.15" />
        <circle cx="100" cy="100" r="42" fill="hsl(324 100% 80%)" opacity="0.2" />
        <ellipse cx="60" cy="101" rx="35" ry="8" fill="hsl(250 70% 28%)" opacity="0.16" />

        {/* 星标天线 */}
        <path
          d="M60 13.5l3.3 4.4 5.2-.9-1.2 5.1 4.1 3.2-4.1 3.2 1.2 5.1-5.2-.9-3.3 4.4-3.3-4.4-5.2.9 1.2-5.1-4.1-3.2 4.1-3.2-1.2-5.1 5.2.9L60 13.5Z"
          fill="#FFD66B"
        />

        {/* 机器人头 */}
        <circle cx="19" cy="73" r="6" fill="hsl(0 0% 100%)" opacity="0.9" />
        <circle cx="101" cy="73" r="6" fill="hsl(0 0% 100%)" opacity="0.9" />
        <rect x="22" y="44.5" width="76" height="60" rx="27" fill="hsl(250 65% 24%)" opacity="0.22" />
        <rect x="22" y="42" width="76" height="60" rx="27" fill={`url(#${head})`} />

        {/* 面罩 + 蓝眼 */}
        <rect x="33" y="56" width="54" height="24" rx="12" fill="hsl(245 42% 22%)" />
        <circle cx="48.5" cy="68" r="5.8" fill="hsl(193 100% 75%)" />
        <circle cx="71.5" cy="68" r="5.8" fill="hsl(193 100% 75%)" />
        <circle cx="50.4" cy="66.2" r="1.9" fill="hsl(0 0% 100%)" />
        <circle cx="73.4" cy="66.2" r="1.9" fill="hsl(0 0% 100%)" />
        <circle cx="48.5" cy="68" r="2.1" fill="hsl(245 35% 15%)" />
        <circle cx="71.5" cy="68" r="2.1" fill="hsl(245 35% 15%)" />

        {/* 微笑 + 腮红 */}
        <path
          d="M50.5 85.5c3 3.2 16 3.2 19 0"
          fill="none"
          stroke={`url(#${pulse})`}
          strokeWidth="2.9"
          strokeLinecap="round"
        />
        <circle cx="35.5" cy="82.5" r="3.2" fill="hsl(340 100% 84%)" opacity="0.95" />
        <circle cx="84.5" cy="82.5" r="3.2" fill="hsl(340 100% 84%)" opacity="0.95" />
      </svg>
    </span>
  );
}

export default BrandMark;