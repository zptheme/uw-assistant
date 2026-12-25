// 保鉴 2.0 图标集：自绘 24 网格线性图标（圆头、1.8 描边），全站唯一图标来源。
// 底栏 4 枚 + 功能 12 枚，规格见 design/保鉴2.0-设计稿.html「图标系统」。
// EXPORTS: TabHome, TabCase, TabKnowledge, TabAsk, IcPlusRing, IcChecklist, IcHistory, IcBell,
//          IcSearch, IcGear, IcFollowup, IcFolder, IcCpu, IcExport, IcShare, IcWechat, IcShield, type AppIcon
import type { SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  size?: number;
  strokeWidth?: number;
}

function base({ size = 24, strokeWidth = 1.8, className, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
    focusable: false,
    ...rest,
  };
}

export type AppIcon = (props: IconProps) => React.JSX.Element;

/* ── 底栏 ─────────────────────────────────────────── */
export const TabHome: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M4 11.5 12 5l8 6.5" />
    <path d="M6.5 10.5V19a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-8.5" />
    <path d="m12 13 .9 1.9 2 .3-1.5 1.4.4 2.1-1.8-1-1.8 1 .4-2.1-1.5-1.4 2-.3L12 13Z" />
  </svg>
);

export const TabCase: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z" />
    <path d="m9.5 12.5 2 2 3.5-3.5" />
  </svg>
);

export const TabKnowledge: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M4.5 6.5c2.5-.9 5-.6 7.5 1 2.5-1.6 5-1.9 7.5-1v11c-2.5-.9-5-.6-7.5 1-2.5-1.6-5-1.9-7.5-1v-11Z" />
    <path d="M12 7.5V18.5" />
  </svg>
);

export const TabAsk: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M4.5 7.5A2.5 2.5 0 0 1 7 5h10a2.5 2.5 0 0 1 2.5 2.5v6A2.5 2.5 0 0 1 17 16H11l-4.5 3.5V16H7a2.5 2.5 0 0 1-2.5-2.5v-6Z" />
    <path d="m12 8.2.8 1.7 1.8.3-1.3 1.3.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.3 1.8-.3.8-1.7Z" />
  </svg>
);

/* ── 功能 ─────────────────────────────────────────── */
export const IcPlusRing: AppIcon = (p) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);

export const IcChecklist: AppIcon = (p) => (
  <svg {...base(p)}>
    <rect x="5" y="4" width="14" height="17" rx="3" />
    <path d="M9 4V3h6v1M9 11h6M9 15h4" />
  </svg>
);

export const IcHistory: AppIcon = (p) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const IcBell: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M6 17h12l-1.5-2.5V10a4.5 4.5 0 0 0-9 0v4.5L6 17Z" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </svg>
);

export const IcSearch: AppIcon = (p) => (
  <svg {...base(p)}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </svg>
);

export const IcGear: AppIcon = (p) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
  </svg>
);

export const IcFollowup: AppIcon = (p) => (
  <svg {...base(p)}>
    <rect x="4" y="5" width="16" height="15" rx="3" />
    <path d="M8 3v4M16 3v4M4 10h16M12 14v2.5l2 1" />
  </svg>
);

export const IcFolder: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z" />
  </svg>
);

export const IcCpu: AppIcon = (p) => (
  <svg {...base(p)}>
    <rect x="6" y="6" width="12" height="12" rx="2.5" />
    <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
    <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
  </svg>
);

export const IcExport: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M12 4v10M8 10l4 4 4-4M5 19h14" />
  </svg>
);

export const IcShare: AppIcon = (p) => (
  <svg {...base(p)}>
    <circle cx="6" cy="12" r="2.2" />
    <circle cx="17" cy="6" r="2.2" />
    <circle cx="17" cy="18" r="2.2" />
    <path d="m8 11 7-4M8 13l7 4" />
  </svg>
);

/** 微信分享：双气泡 + 圆点（自绘，保持与 2.0 图标同一描边规范） */
export const IcWechat: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M9.6 5.2c-3.4 0-6.1 2.1-6.1 4.8 0 1.5.8 2.9 2.1 3.8l-.5 1.9 2.1-1.1c.8.2 1.6.4 2.4.4" />
    <path d="M14.6 9.3c3 0 5.5 1.9 5.5 4.3 0 1.4-.8 2.6-2 3.5l.5 1.8-2-1c-.6.2-1.3.3-2 .3-3 0-5.5-1.9-5.5-4.3s2.5-4.6 5.5-4.6Z" />
    <circle cx="7.9" cy="8.9" r=".75" fill="currentColor" stroke="none" />
    <circle cx="11.4" cy="8.9" r=".75" fill="currentColor" stroke="none" />
  </svg>
);

export const IcShield: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M12 3.5 19 6v5.5c0 4.2-2.8 7.3-7 8.8-4.2-1.5-7-4.6-7-8.8V6l7-2.5Z" />
    <path d="m9 12 2.2 2.2L15 10.4" />
  </svg>
);

export const IcArrowRight: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="M5 12h13M13 6l6 6-6 6" />
  </svg>
);

export const IcChevronLeft: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="m14.5 5-7 7 7 7" />
  </svg>
);

export const IcChevronRight: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="m9.5 5 7 7-7 7" />
  </svg>
);

export const IcClose: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

export const IcSpark: AppIcon = (p) => (
  <svg {...base(p)}>
    <path d="m12 3 2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3Z" />
  </svg>
);