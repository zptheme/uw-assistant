// 渐变头：全站页面的统一顶部（首页问候版 / 二级页紧凑版）。
// 移动端全宽贴边（含刘海安全区），桌面端收成圆角卡片；吉祥物固定贴右上，标题区自动留 78px 避让。
// EXPORTS: AppHero
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/haptics';
import { Mascot } from './Mascot';

export interface AppHeroProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** 标题上方的胶囊信息（角色 / 状态 / 计数） */
  eyebrow?: ReactNode;
  /** 首页版左侧头像文字（如「管」） */
  avatar?: string;
  /** 显示返回按钮；不传 onBack 时默认 navigate(-1) */
  back?: boolean;
  onBack?: () => void;
  /** 右上角吉祥物 */
  mascot?: boolean;
  /** 右上角自定义插画（传了就不再画默认吉祥物） */
  illustration?: ReactNode;
  /** 右上角操作（图标按钮） */
  actions?: ReactNode;
  children?: ReactNode;
  /** 二级页压低头部高度 */
  compact?: boolean;
  className?: string;
}

export function AppHero({
  title,
  subtitle,
  eyebrow,
  avatar,
  back,
  onBack,
  mascot,
  illustration,
  actions,
  children,
  compact,
  className,
}: AppHeroProps) {
  const navigate = useNavigate();

  return (
    <header className={cn('hero-panel', compact && 'is-compact', className)}>
      <div className="relative z-[3] flex items-center gap-2">
        {back ? (
          <button
            type="button"
            aria-label="返回"
            className="hero-icon-btn -ml-1"
            onClick={() => {
              haptic();
              if (onBack) onBack();
              else navigate(-1);
            }}
          >
            <ChevronLeft className="size-5" />
          </button>
        ) : null}
        {avatar ? <span className="hero-avatar">{avatar}</span> : null}
        {eyebrow}
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>

      {/* 视差层：光晕随滚动缓慢下移，插画叠加下拉放大（见 app-design.css「视差头图」） */}
      <span className="hero-glow" aria-hidden />

      {illustration ? (
        <span className="hero-mascot hero-illustration hero-art">{illustration}</span>
      ) : mascot ? (
        <Mascot className="hero-mascot" small={compact} />
      ) : null}

      <h1 className={cn('hero-title relative z-[2] mt-4', back && 'mt-3', (mascot || illustration) && 'pr-[78px]')}>{title}</h1>
      {subtitle ? <p className={cn('hero-sub relative z-[2]', (mascot || illustration) && 'pr-[78px]')}>{subtitle}</p> : null}
      {children}
    </header>
  );
}

export default AppHero;
