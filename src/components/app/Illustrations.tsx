// 参考稿同风格的彩色图形图标（填补 Lucide 线性图标无法表达的「彩色插画图标」位）。
// 统一画法：48×48 视框 / 圆角方块底 + 白色主体 + 高光，仅在图标内部使用渐变（页面不铺大面积渐变）。
// EXPORTS: IcoCaseDoc, IcoAssess, IcoChecklist, IcoHistory, IcoBell, IcoIdCard,
//          IcoFamily, IcoGuideDoc, IcoGuideTip, IcoFolder, IcoMoney, IcoShieldDoc, HeroRobot
import { cn } from '@/lib/utils';

type Props = { className?: string; size?: number };

const box = (size = 40) => ({ width: size, height: size });

/* ---------- 案例 / 资料：纸页 + 盾牌勾 ---------- */
export function IcoCaseDoc({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-doc" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6FDCEA" />
          <stop offset="1" stopColor="#1E9BD3" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-doc)" />
      <rect x="13" y="10" width="20" height="26" rx="4" fill="#fff" />
      <rect x="17" y="16" width="12" height="2.6" rx="1.3" fill="#B7E7F1" />
      <rect x="17" y="21" width="12" height="2.6" rx="1.3" fill="#B7E7F1" />
      <rect x="17" y="26" width="7" height="2.6" rx="1.3" fill="#B7E7F1" />
      <circle cx="33" cy="31" r="8" fill="#20B98D" stroke="#fff" strokeWidth="2.2" />
      <path d="M29.6 31.2l2.3 2.3 4.3-4.6" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 评估：盾牌勾 ---------- */
export function IcoAssess({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-shield" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5FE0C0" />
          <stop offset="1" stopColor="#12A98A" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-shield)" />
      <path d="M24 10l10 3.6v9.2c0 6.6-4.2 11.4-10 13.8-5.8-2.4-10-7.2-10-13.8v-9.2L24 10z" fill="#fff" />
      <path d="M19.6 23.6l3.2 3.2 6-6.4" stroke="#12A98A" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 告知清单：写字板 ---------- */
export function IcoChecklist({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-list" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFCF7A" />
          <stop offset="1" stopColor="#F59A1F" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-list)" />
      <rect x="12" y="12" width="24" height="28" rx="4.5" fill="#fff" />
      <rect x="19" y="8.5" width="10" height="6" rx="2.6" fill="#FFD79A" />
      <path d="M17 21.6l1.9 1.9 3.4-3.6" stroke="#F59A1F" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 30.6l1.9 1.9 3.4-3.6" stroke="#F59A1F" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="25" y="21" width="8" height="2.4" rx="1.2" fill="#F7DFB8" />
      <rect x="25" y="30" width="8" height="2.4" rx="1.2" fill="#F7DFB8" />
    </svg>
  );
}

/* ---------- 历史：时钟 + 回转箭头 ---------- */
export function IcoHistory({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-clock" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B9A6FF" />
          <stop offset="1" stopColor="#6C5CE7" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-clock)" />
      <circle cx="24" cy="25" r="11" fill="#fff" />
      <path d="M24 18.5V25l4.2 2.6" stroke="#6C5CE7" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14.6 15.2l4.4.6-.7 4.4" stroke="#EDE8FF" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 提醒：铃铛 ---------- */
export function IcoBell({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-bell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7FE6E0" />
          <stop offset="1" stopColor="#12A9B3" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-bell)" />
      <path d="M24 11.5a8.5 8.5 0 00-8.5 8.5v5.4l-2.2 3.2a1.6 1.6 0 001.3 2.5h18.8a1.6 1.6 0 001.3-2.5l-2.2-3.2V20a8.5 8.5 0 00-8.5-8.5z" fill="#fff" />
      <path d="M20.8 33.4a3.4 3.4 0 006.4 0" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/* ---------- 联系人 / 证件核对 ---------- */
export function IcoIdCard({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-id" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8FC7FF" />
          <stop offset="1" stopColor="#2C7BE5" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-id)" />
      <rect x="9.5" y="14" width="29" height="20" rx="3.6" fill="#fff" />
      <circle cx="18" cy="22" r="3.2" fill="#8FC7FF" />
      <path d="M13.6 29.6c.6-2.4 2.4-3.6 4.4-3.6s3.8 1.2 4.4 3.6z" fill="#8FC7FF" />
      <rect x="26" y="20" width="8" height="2.4" rx="1.2" fill="#CFE4FF" />
      <rect x="26" y="25" width="6" height="2.4" rx="1.2" fill="#CFE4FF" />
      <circle cx="35" cy="33" r="6.4" fill="#20B98D" stroke="#fff" strokeWidth="2" />
      <path d="M32.4 33.1l1.9 1.9 3.3-3.6" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 家庭 / 多人 ---------- */
export function IcoFamily({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-fam-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8FC7FF" />
          <stop offset="1" stopColor="#2C7BE5" />
        </linearGradient>
        <linearGradient id="uw-ic-fam-b" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC3A8" />
          <stop offset="1" stopColor="#F2794F" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-fam-a)" />
      <circle cx="29.4" cy="19.6" r="5.8" fill="#fff" opacity="0.6" />
      <path d="M23.4 31.8c0-4.2 2.7-6.6 6-6.6s6 2.4 6 6.6z" fill="#fff" opacity="0.6" />
      <circle cx="19.2" cy="21" r="6.8" fill="#fff" />
      <path d="M11.6 33.6c0-4.8 3.4-7.6 7.6-7.6s7.6 2.8 7.6 7.6z" fill="#fff" />
    </svg>
  );
}

/* ---------- 指南：资料准备 ---------- */
export function IcoGuideDoc({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-guide-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9FE6F5" />
          <stop offset="1" stopColor="#28B4D6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-guide-a)" />
      <rect x="14" y="9" width="18" height="24" rx="3" fill="#EAF8FD" />
      <rect x="17.5" y="14" width="11" height="2.4" rx="1.2" fill="#9FDCEC" />
      <rect x="17.5" y="19" width="11" height="2.4" rx="1.2" fill="#9FDCEC" />
      <rect x="17.5" y="24" width="7" height="2.4" rx="1.2" fill="#9FDCEC" />
      <path d="M18 33.6l4.6 4.6L34 26.4" stroke="#20B98D" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 指南：小贴士 ---------- */
export function IcoGuideTip({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-guide-b" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE0A3" />
          <stop offset="1" stopColor="#F2A93B" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-guide-b)" />
      <path d="M24 9.5a9.5 9.5 0 00-5.6 17.2c.9.7 1.4 1.6 1.6 2.6h8c.2-1 .7-1.9 1.6-2.6A9.5 9.5 0 0024 9.5z" fill="#fff" />
      <rect x="19.6" y="31.6" width="8.8" height="2.8" rx="1.4" fill="#FFF1D6" />
      <rect x="20.8" y="35.4" width="6.4" height="2.4" rx="1.2" fill="#FFF1D6" />
    </svg>
  );
}

/* ---------- 文件夹 ---------- */
export function IcoFolder({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-folder" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8EE6D5" />
          <stop offset="1" stopColor="#17A98C" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-folder)" />
      <path d="M10 16.5a3 3 0 013-3h6.2l3 3.4H35a3 3 0 013 3v12.6a3 3 0 01-3 3H13a3 3 0 01-3-3z" fill="#fff" />
      <rect x="16" y="21" width="16" height="2.6" rx="1.3" fill="#BEEFE4" />
      <rect x="16" y="26" width="11" height="2.6" rx="1.3" fill="#BEEFE4" />
    </svg>
  );
}

/* ---------- 保额：金币堆 ---------- */
export function IcoMoney({ className, size }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-money" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFD98A" />
          <stop offset="1" stopColor="#F0A020" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#uw-ic-money)" />
      <ellipse cx="24" cy="34.5" rx="12" ry="4.4" fill="#FFE7B6" />
      <ellipse cx="24" cy="30" rx="12" ry="4.4" fill="#FFD98A" />
      <ellipse cx="24" cy="25.5" rx="12" ry="4.4" fill="#FFF3D8" />
      <circle cx="24" cy="17.5" r="8" fill="#fff" />
      <path d="M21 13.6l3 3.4 3-3.4M24 17v7M20.6 19.4h6.8M20.6 22h6.8" stroke="#F0A020" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 大号：纸页 + 盾牌（总览卡左侧） ---------- */
export function IcoShieldDoc({ className, size }: Props) {
  return (
    <svg viewBox="0 0 64 64" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-big-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8FE3F2" />
          <stop offset="1" stopColor="#20A6CE" />
        </linearGradient>
      </defs>
      <rect x="16" y="8" width="30" height="40" rx="7" fill="#fff" opacity="0.92" />
      <rect x="22" y="17" width="18" height="3.6" rx="1.8" fill="#BFE9F5" />
      <rect x="22" y="24.5" width="18" height="3.6" rx="1.8" fill="#BFE9F5" />
      <rect x="22" y="32" width="11" height="3.6" rx="1.8" fill="#BFE9F5" />
      <path d="M42 22l13 4.6v11.8c0 8.6-5.4 14.8-13 18-7.6-3.2-13-9.4-13-18V26.6L42 22z" fill="url(#uw-ic-big-a)" stroke="#fff" strokeWidth="3" />
      <path d="M36 39.6l4.4 4.4 8-8.6" stroke="#fff" strokeWidth="3.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="15" cy="14" r="2.6" fill="#8FE3F2" opacity="0.8" />
      <circle cx="13" cy="24" r="1.8" fill="#8FE3F2" opacity="0.6" />
    </svg>
  );
}

/* ---------- 底部导航（选中态）：首页 / 知识库 / 问一问 ---------- */
export function IcoHome({ className, size = 24 }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-home" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#63DDEB" />
          <stop offset="1" stopColor="#159DC4" />
        </linearGradient>
      </defs>
      <path d="M24 6.5l16 12.4V39a3.5 3.5 0 01-3.5 3.5h-25A3.5 3.5 0 018 39V18.9L24 6.5z" fill="url(#uw-ic-home)" />
      <rect x="19" y="26" width="10" height="16.5" rx="3" fill="#fff" />
      <rect x="13.5" y="19" width="6" height="6" rx="2" fill="#CFF4FA" />
      <rect x="28.5" y="19" width="6" height="6" rx="2" fill="#CFF4FA" />
    </svg>
  );
}

export function IcoBook({ className, size = 24 }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-book" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8FD0FF" />
          <stop offset="1" stopColor="#3A7BE0" />
        </linearGradient>
      </defs>
      <path d="M24 10.5c-4.6-2.6-9.6-3.4-14-3v28c4.4-.4 9.4.4 14 3 4.6-2.6 9.6-3.4 14-3v-28c-4.4-.4-9.4.4-14 3z" fill="url(#uw-ic-book)" />
      <path d="M24 10.5v28" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="13.5" y="16" width="7" height="2.4" rx="1.2" fill="#D6EAFF" />
      <rect x="27.5" y="16" width="7" height="2.4" rx="1.2" fill="#D6EAFF" />
    </svg>
  );
}

export function IcoChat({ className, size = 24 }: Props) {
  return (
    <svg viewBox="0 0 48 48" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-ic-chat" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7FE7D6" />
          <stop offset="1" stopColor="#12A98A" />
        </linearGradient>
      </defs>
      <path d="M24 8c9.4 0 17 6.4 17 14.3 0 7.9-7.6 14.3-17 14.3-2 0-3.9-.3-5.7-.8l-7 3.5 1.9-6.4C9.6 30.4 7 26.6 7 22.3 7 14.4 14.6 8 24 8z" fill="url(#uw-ic-chat)" />
      <circle cx="17.5" cy="22" r="2.5" fill="#fff" />
      <circle cx="24" cy="22" r="2.5" fill="#fff" />
      <circle cx="30.5" cy="22" r="2.5" fill="#fff" />
    </svg>
  );
}

export function HeroRobot({ className, size = 104 }: Props) {
  return (
    <svg viewBox="0 0 104 104" {...box(size)} className={cn('shrink-0', className)} aria-hidden focusable="false">
      <defs>
        <linearGradient id="uw-hero-head" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5CD8E8" />
          <stop offset="1" stopColor="#2F8FE0" />
        </linearGradient>
        <linearGradient id="uw-hero-clip" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E4F6FA" />
        </linearGradient>
      </defs>
      {/* 底光 */}
      <ellipse cx="52" cy="95" rx="30" ry="5.5" fill="#25AFC4" opacity="0.16" />
      {/* 文件夹 */}
      <path d="M14 62h26l5 6h22a5 5 0 015 5v14a5 5 0 01-5 5H14a5 5 0 01-5-5V67a5 5 0 015-5z" fill="#FFD79A" />
      <path d="M14 62h26l5 6h22a5 5 0 015 5H9v-6a5 5 0 015-5z" fill="#FFE6BC" />
      {/* 机器人身体 */}
      <rect x="46" y="52" width="34" height="30" rx="13" fill="url(#uw-hero-head)" />
      <rect x="52" y="58" width="22" height="16" rx="7" fill="#EAF9FC" />
      <circle cx="59" cy="66" r="2.6" fill="#2F8FE0" />
      <circle cx="68" cy="66" r="2.6" fill="#2F8FE0" />
      {/* 头 */}
      <rect x="44" y="16" width="38" height="32" rx="12" fill="url(#uw-hero-head)" />
      <rect x="50" y="24" width="26" height="16" rx="7" fill="#F4FCFE" />
      <circle cx="59" cy="32" r="3.2" fill="#1F7FC8" />
      <circle cx="68" cy="32" r="3.2" fill="#1F7FC8" />
      <path d="M62 41c1.4 1.4 3 1.4 4.4 0" stroke="#2F8FE0" strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* 天线 */}
      <path d="M63 16v-5" stroke="#7FDDEB" strokeWidth="3" strokeLinecap="round" />
      <circle cx="63" cy="9" r="4.2" fill="#7FDDEB" />
      {/* 耳朵 */}
      <rect x="38" y="27" width="6" height="12" rx="3" fill="#3FB6DC" />
      <rect x="82" y="27" width="6" height="12" rx="3" fill="#3FB6DC" />
      {/* 手里的资料 */}
      <rect x="16" y="40" width="20" height="22" rx="4" fill="url(#uw-hero-clip)" stroke="#BEE6EF" />
      <rect x="21" y="46" width="10" height="2.4" rx="1.2" fill="#A9DDE9" />
      <rect x="21" y="51" width="10" height="2.4" rx="1.2" fill="#A9DDE9" />
      {/* 盾牌 */}
      <path d="M78 52l14 5v11c0 8-5.6 13.4-14 16-8.4-2.6-14-8-14-16V57l14-5z" fill="#20B98D" stroke="#fff" strokeWidth="3" />
      <path d="M72.4 68.6l4 4 7.2-7.8" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {/* 星点 */}
      <circle cx="92" cy="22" r="3" fill="#8FE3F2" opacity="0.9" />
      <circle cx="97" cy="34" r="1.8" fill="#8FE3F2" opacity="0.6" />
    </svg>
  );
}
