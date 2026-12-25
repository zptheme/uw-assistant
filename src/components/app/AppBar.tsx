// AppBar —— 保鉴 2.0 移动端统一顶栏（所有页面右侧固定「提醒 / 搜索 / 设置」三圆钮）。
// · 首页传 home：左侧当前用户的头像 + 昵称 + 个性签名（点按弹半屏个性设置） + 右侧三圆钮。
// · 二级页默认：左返回圆钮 + 居中迷你标题 + 本页操作（如有）+ 右侧三圆钮。
// 已取消旧版滚动收起大标题（那套 collapsing 逻辑是标题闪烁的来源），顶栏高度恒定。
// EXPORTS: AppBar, type AppBarProps
import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { haptic } from '@/lib/haptics';
import { useNoticeItems } from '@/components/mobile/notices';
import { openNotifications, openSearchSheet } from '@/components/mobile/MobileOverlays';
import { IcBell, IcChevronLeft, IcGear, IcSearch } from '@/components/icons';
import { useAppStore } from '@/stores/app-store';
import { UserAvatar } from './UserAvatar';
import { ProfileSheet } from './ProfileSheet';

export interface AppBarProps {
  title?: string;
  subtitle?: ReactNode;
  /** 左侧返回按钮，默认显示；不传 onBack 时默认后退（没有历史则回工作台） */
  back?: boolean;
  onBack?: () => void;
  /** 顶栏右侧的本页主操作（编辑 / 导出等），排在三个全局圆钮之前 */
  action?: ReactNode;
  /** 首页模式：左侧品牌小字，不显示返回与标题 */
  home?: boolean;
  /** 兼容旧参数（忽略） */
  compact?: boolean;
  className?: string;
}

export function AppBar({ title, subtitle, back = true, onBack, action, home = false, className }: AppBarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { unread } = useNoticeItems();
  const [profileOpen, setProfileOpen] = useState(false);
  const uiNickname = useAppStore((s) => s.uiNickname);
  const uiSignature = useAppStore((s) => s.uiSignature);
  const uiAvatar = useAppStore((s) => s.uiAvatar);

  const handleBack = () => {
    haptic();
    if (onBack) onBack();
    else if (location.key === 'default') navigate('/');
    else navigate(-1);
  };

  const actions = (
    <div className="app-bar-actions">
      {action}
      <button
        type="button"
        aria-label={unread.length > 0 ? `提醒，${unread.length} 条待处理` : '提醒'}
        className="app-bar-btn"
        onClick={() => { haptic(); openNotifications(); }}
      >
        <IcBell size={19} />
        {unread.length > 0 && (
          <span className="app-bar-dot" aria-hidden>{unread.length > 9 ? '9+' : unread.length}</span>
        )}
      </button>
      <button
        type="button"
        aria-label="搜索"
        className="app-bar-btn"
        onClick={() => { haptic(); openSearchSheet(); }}
      >
        <IcSearch size={19} />
      </button>
      <button
        type="button"
        aria-label="设置"
        className="app-bar-btn"
        onClick={() => { haptic(); navigate('/settings'); }}
      >
        <IcGear size={19} />
      </button>
    </div>
  );

  if (home) {
    return (
      <>
      <header className={cn('app-bar-home lg:hidden', className)}>
        <button
          type="button"
          className="app-bar-profile"
          aria-label="编辑头像、昵称和个性签名"
          onClick={() => { haptic(); setProfileOpen(true); }}
        >
          <UserAvatar value={uiAvatar} size={38} label="我的头像" className="shadow-[var(--shadow-card)]" />
          <span className="app-bar-profile-text">
            <span className="app-bar-profile-name">{uiNickname}</span>
            <span className="app-bar-profile-sign">{uiSignature || '点击设置个性签名'}</span>
          </span>
        </button>
        {actions}
      </header>
      <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} />
      </>
    );
  }

  return (
    <header className={cn('app-bar lg:hidden', className)}>
      <div className="flex w-full items-center gap-1.5">
        <div className="flex w-9 shrink-0 items-center">
          {back ? (
            <button type="button" aria-label="返回" className="app-bar-btn is-back" onClick={handleBack}>
              <IcChevronLeft size={21} />
            </button>
          ) : null}
        </div>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-[16px] font-bold leading-tight tracking-[-0.01em] text-ink">{title}</h1>
          {subtitle ? <div className="mt-0.5 truncate text-[11px] leading-none text-ink-faint">{subtitle}</div> : null}
        </div>
        {actions}
      </div>
    </header>
  );
}

export default AppBar;