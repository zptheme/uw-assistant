// 吉祥物「小保」——保鉴 2.0：白色圆角机器人头（深色面罩 + 蓝眼）+ 头顶星标 + 右下盾牌徽章。
// 纯 SVG 零图片依赖；小尺寸（底栏圆球 / 头像）自动隐藏星标与盾牌，只留面罩。
// EXPORTS: Mascot, type MascotProps
import { cn } from '@/lib/utils';

export interface MascotProps {
  className?: string;
  /** 紧凑尺寸：隐藏星标与盾牌，只保留机器人脸 */
  small?: boolean;
  /** 方形边长，默认 64 */
  size?: number;
  /** 静态场景（空态图标）关闭浮动/眨眼动画 */
  still?: boolean;
}

export function Mascot({ className, small, size = 64, still }: MascotProps) {
  const s = small ? Math.min(size, 52) : size;
  const uid = small ? 'sm' : 'lg';
  return (
    <span
      className={cn('mascot', small && 'mascot-sm', still && 'mascot-still', className)}
      style={{ width: s, height: s }}
      aria-hidden
    >
      <svg viewBox="0 0 120 120" width="100%" height="100%" focusable="false">
        <defs>
          <radialGradient id={`bao-head-${uid}`} cx="0.35" cy="0.28" r="0.95">
            <stop offset="0" stopColor="var(--card)" />
            <stop offset="1" stopColor="var(--primary-soft)" />
          </radialGradient>
          <linearGradient id={`bao-badge-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--mascot-grad-a)" />
            <stop offset="1" stopColor="var(--mascot-grad-b)" />
          </linearGradient>
        </defs>
        {!small && (
          <path
            d="M60 12l3.6 4.6 5.6-1-1.4 5.6 4.6 3.2-4.6 3.2 1.4 5.6-5.6-1-3.6 4.6-3.6-4.6-5.6 1 1.4-5.6-4.6-3.2 4.6-3.2-1.4-5.6 5.6 1L60 12Z"
            fill="var(--mascot-antenna-dot)"
          />
        )}
        <rect x="22" y="30" width="76" height="68" rx="31" fill={`url(#bao-head-${uid})`} stroke="var(--mascot-antenna-stem)" strokeWidth="2.5" />
        <rect x="32" y="47" width="56" height="28" rx="14" fill="var(--ink)" />
        <g className="mascot-eyes">
          <circle className="mascot-eye" cx="48" cy="61" r="6.6" fill="hsl(198 100% 78%)" />
          <circle className="mascot-eye" cx="72" cy="61" r="6.6" fill="hsl(198 100% 78%)" />
          <circle cx="50.5" cy="58.5" r="2" fill="var(--card)" />
          <circle cx="74.5" cy="58.5" r="2" fill="var(--card)" />
          <circle cx="48" cy="61" r="2.4" fill="var(--ink)" />
          <circle cx="72" cy="61" r="2.4" fill="var(--ink)" />
        </g>
        <path d="M50 84c3.4 4 16.6 4 20 0" stroke="var(--mascot-grad-a)" strokeWidth="3" strokeLinecap="round" fill="none" />
        <circle cx="35" cy="82" r="3.6" fill="hsl(344 100% 84%)" />
        <circle cx="85" cy="82" r="3.6" fill="hsl(344 100% 84%)" />
        {!small && (
          <>
            <circle cx="97" cy="93" r="13" fill={`url(#bao-badge-${uid})`} />
            <path d="M91.5 93.2l3.6 3.6 7-7" stroke="var(--primary-foreground)" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
      </svg>
    </span>
  );
}

export default Mascot;