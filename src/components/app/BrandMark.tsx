// 保鉴品牌标识：渐变圆角方底 + 白色守护盾 + 心电脉冲 + 星芒（与桌面/安卓图标同源）。
// 纯 SVG，使用唯一渐变 id，可多处同时渲染。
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
  const pulse = `bm-pulse-${uid}`;
  const shield = `bm-shield-${uid}`;
  return (
    <span
      className={cn('brand-mark', glow && 'brand-mark-glow', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 120 120" width="100%" height="100%" focusable="false">
        <defs>
          <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="hsl(235 100% 66%)" />
            <stop offset="0.52" stopColor="hsl(255 88% 66%)" />
            <stop offset="1" stopColor="hsl(274 100% 68%)" />
          </linearGradient>
          <linearGradient id={shield} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="hsl(0 0% 100%)" />
            <stop offset="1" stopColor="hsl(252 100% 96%)" />
          </linearGradient>
          <linearGradient id={pulse} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="hsl(235 100% 64%)" />
            <stop offset="1" stopColor="hsl(270 95% 64%)" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="112" height="112" rx="28" fill={`url(#${bg})`} />
        <circle cx="36" cy="30" r="44" fill="hsl(0 0% 100%)" opacity="0.14" />
        <circle cx="98" cy="104" r="40" fill="hsl(322 100% 78%)" opacity="0.18" />
        <path
          d="M60 24.5 C 67 29 75.5 31 83.5 31.7 C 84.5 55.8 80.6 74.2 60 95 C 39.4 74.2 35.5 55.8 36.5 31.7 C 44.5 31 53 29 60 24.5 Z"
          fill="hsl(250 60% 20%)"
          opacity="0.16"
          transform="translate(0 1.6)"
        />
        <path
          d="M60 24.5 C 67 29 75.5 31 83.5 31.7 C 84.5 55.8 80.6 74.2 60 95 C 39.4 74.2 35.5 55.8 36.5 31.7 C 44.5 31 53 29 60 24.5 Z"
          fill={`url(#${shield})`}
        />
        <path
          d="M41 59 H 49.6 L 54.2 49.4 L 60.3 69.8 L 66 52.8 L 70 59 H 78.6"
          fill="none"
          stroke={`url(#${pulse})`}
          strokeWidth="5.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M87 17.5 L 88.7 22.4 L 93.6 24.1 L 88.7 25.8 L 87 30.7 L 85.3 25.8 L 80.4 24.1 L 85.3 22.4 Z" fill="hsl(0 0% 100%)" />
      </svg>
    </span>
  );
}

export default BrandMark;