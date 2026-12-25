// 用户头像：默认渲染「小保」机器人（6 款预设配色），选择相册照片时渲染圆形裁剪图片。
// EXPORTS: UserAvatar, type UserAvatarProps
import { AVATAR_PRESETS, DEFAULT_AVATAR, avatarPresetId, isCustomAvatar } from '@/lib/avatar';
import { cn } from '@/lib/utils';

export interface UserAvatarProps {
  value?: string | null;
  size?: number;
  className?: string;
  /** 传入后提供 img 语义与无障碍标签 */
  label?: string;
}

export function UserAvatar({ value, size = 44, className, label }: UserAvatarProps) {
  const raw = value || DEFAULT_AVATAR;
  const boxStyle = { width: size, height: size };

  if (isCustomAvatar(raw)) {
    return (
      <span
        className={cn('relative inline-flex shrink-0 overflow-hidden rounded-full bg-muted shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)]', className)}
        style={boxStyle}
      >
        <img
          src={raw}
          alt={label ?? '头像'}
          className="size-full object-cover"
          draggable={false}
        />
      </span>
    );
  }

  const preset = AVATAR_PRESETS.find((p) => p.id === avatarPresetId(raw)) ?? AVATAR_PRESETS[0];
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)]', className)}
      style={{ ...boxStyle, background: `linear-gradient(140deg, ${preset.from} 0%, ${preset.to} 100%)` }}
    >
      <svg viewBox="0 0 120 120" width="100%" height="100%" focusable="false">
        {/* 头顶星标 */}
        <path
          d="M60 8.5l3.4 4.5 5.4-.9-1.3 5.3 4.2 3.3-4.2 3.3 1.3 5.3-5.4-.9-3.4 4.5-3.4-4.5-5.4.9 1.3-5.3-4.2-3.3 4.2-3.3-1.3-5.3 5.4.9L60 8.5Z"
          fill="#FFD66B"
        />
        {/* 机器人头 */}
        <circle cx="15" cy="69" r="7" fill="rgba(255,255,255,0.82)" />
        <circle cx="105" cy="69" r="7" fill="rgba(255,255,255,0.82)" />
        <rect x="17" y="34" width="86" height="68" rx="31" fill="rgba(28,24,82,0.18)" transform="translate(0 2.5)" />
        <rect x="17" y="34" width="86" height="68" rx="31" fill="#FFFFFF" />
        {/* 面罩 + 眼睛 */}
        <rect x="29" y="51" width="62" height="28" rx="14" fill="#24234D" />
        <circle cx="47.5" cy="65" r="6.6" fill="#7FE3F7" />
        <circle cx="72.5" cy="65" r="6.6" fill="#7FE3F7" />
        <circle cx="49.8" cy="62.8" r="2.1" fill="#FFFFFF" />
        <circle cx="74.8" cy="62.8" r="2.1" fill="#FFFFFF" />
        <circle cx="47.5" cy="65" r="2.4" fill="#191936" />
        <circle cx="72.5" cy="65" r="2.4" fill="#191936" />
        {/* 微笑 + 腮红 */}
        <path d="M51 84.5c3.3 3.8 14.7 3.8 18 0" stroke="#5B6CFF" strokeWidth="3" strokeLinecap="round" fill="none" />
        <circle cx="33" cy="82" r="3.6" fill="#FFB7D2" opacity="0.92" />
        <circle cx="87" cy="82" r="3.6" fill="#FFB7D2" opacity="0.92" />
      </svg>
    </span>
  );
}

export default UserAvatar;