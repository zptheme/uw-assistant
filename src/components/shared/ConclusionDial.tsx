// 核保结论「档位盘」符号（方向 C）：开口圆环 + 指针。
// 七档（优选体 → 建议人工）对应盘面 -68°…+68°，一眼看出「结论停在哪个区间」，
// 比纯色块徽章克制，也是这个产品独有、同业不会用的语义。
// 颜色一律 currentColor：外壳由 ConclusionBadge 的色阶决定，符号自己不上色。
// EXPORTS: ConclusionDial
import { cn } from '@/lib/utils';

/** 盘面几何（viewBox 24×24，开口朝下留出指针落点） */
const CX = 12;
const CY = 13.2;
const R = 6.6;
const START = -110;
const SWEEP = 220;
const LEVELS = 7;

const polar = (deg: number, r: number) => {
  const rad = (deg * Math.PI) / 180;
  return [CX + r * Math.sin(rad), CY - r * Math.cos(rad)] as const;
};

const [sx, sy] = polar(START, R);
const [ex, ey] = polar(START + SWEEP, R);
const ARC = `M${sx.toFixed(2)} ${sy.toFixed(2)} A${R} ${R} 0 1 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
/** 弧长：算进度弧要用（strokeDasharray 按比例露出） */
const ARC_LEN = (R * SWEEP * Math.PI) / 180;

/** level 1…7 → 盘面角度：最宽松停在左下，最严停在右下 */
const angleOf = (level: number) => {
  const clamped = Math.min(LEVELS, Math.max(1, level));
  return START + ((clamped - 1) / (LEVELS - 1)) * SWEEP;
};

export function ConclusionDial({
  level,
  compact = false,
  className,
}: {
  level: number;
  /** 14px 以内的场合（徽章）用极简版：去掉进度弧、加粗弧与指针，缩小后方向仍可辨 */
  compact?: boolean;
  className?: string;
}) {
  const angle = angleOf(level);
  const filled = ((angle - START) / SWEEP) * ARC_LEN;
  const arcWidth = compact ? 3.4 : 3.1;
  const pinLen = compact ? 5 : 4.2;

  return (
    <svg viewBox="0 0 24 24" className={cn('size-3.5 shrink-0', className)} aria-hidden="true" fill="none">
      {/* 底弧：整条刻度区间 */}
      <path d={ARC} stroke="currentColor" strokeWidth={arcWidth} strokeLinecap="round" opacity={compact ? 0.24 : 0.26} />
      {/* 进度弧：从最宽松到当前档位（level=1 时长度 0，不画；小尺寸不画，避免细节糊成一团） */}
      {!compact && filled > 0.4 && (
        <path
          d={ARC}
          stroke="currentColor"
          strokeWidth={arcWidth}
          strokeLinecap="round"
          strokeDasharray={`${filled.toFixed(2)} ${ARC_LEN.toFixed(2)}`}
        />
      )}
      {/* 指针：指向当前档位 */}
      <line
        x1={CX}
        y1={CY}
        x2={CX}
        y2={CY - pinLen}
        stroke="currentColor"
        strokeWidth={compact ? 2.8 : 2.5}
        strokeLinecap="round"
        transform={`rotate(${angle.toFixed(1)} ${CX} ${CY})`}
      />
      <circle cx={CX} cy={CY} r="1.7" fill="currentColor" />
    </svg>
  );
}
