// 展示格式化工具
// EXPORTS: fmtYuan, fmtMoney, fmtCny, parseYuanToCents, fmtDate, fmtDateTime,
//          ageFromBirth, fmtPercent, toWan, parseTags, fmtTags,
//          fmtWan, parseWanToCents, WAN_QUICK_OPTIONS
import { format, isValid, parseISO } from 'date-fns';

/** 分 → 元（千分位，0 位小数），用于保额等大额展示 */
export function fmtYuan(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return (cents / 100).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
}

/**
 * 保额主口径：分 → 「50 万」/「5,000 元」。
 * 重疾保额动辄几十万，用「元」平铺会让代理人一眼看不出量级、也容易多输一个 0；
 * ≥ 1 万统一按「万」显示，不足 1 万仍按「元」（小额意外/医疗场景）。
 */
export function fmtWan(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return '—';
  const yuan = cents / 100;
  if (Math.abs(yuan) < 10_000) return `${yuan.toLocaleString('zh-CN', { maximumFractionDigits: 0 })} 元`;
  const wan = yuan / 10_000;
  const text = wan >= 100 ? wan.toFixed(0) : wan.toFixed(wan % 1 === 0 ? 0 : 1);
  return `${Number(text).toLocaleString('zh-CN')} 万`;
}

/** 「万元」输入字符串 → 分（录入页专用，输入 50 表示 50 万） */
export function parseWanToCents(input: string | number): number {
  const n = typeof input === 'string' ? Number(input.replace(/[,¥\s]/g, '')) : input;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 10_000 * 100);
}

/** 录入页保额快选档位（万元）：覆盖绝大多数重疾 / 医疗 / 寿险场景 */
export const WAN_QUICK_OPTIONS = [10, 20, 30, 50, 100];

/** 分 → 元（千分位，2 位小数） */
export function fmtMoney(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return (cents / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 分 → "¥1.23 万" 风格 */
export function fmtCny(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  const yuan = cents / 100;
  if (Math.abs(yuan) >= 1e8) return `¥${(yuan / 1e8).toFixed(2)}亿`;
  if (Math.abs(yuan) >= 1e4) return `¥${(yuan / 1e4).toFixed(1)}万`;
  return `¥${yuan.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}`;
}

/** "1,234,567" → 分（元输入字符串） */
export function parseYuanToCents(input: string | number): number {
  const n = typeof input === 'string' ? Number(input.replace(/[,¥\s]/g, '')) : input;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? parseISO(iso) : iso;
  if (!isValid(d)) return '—';
  return format(d, 'yyyy-MM-dd');
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = parseISO(iso);
  if (!isValid(d)) return '—';
  return format(d, 'yyyy-MM-dd HH:mm');
}

export function ageFromBirth(birth: string | null | undefined): number | null {
  if (!birth) return null;
  const b = parseISO(birth);
  if (!isValid(b)) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age -= 1;
  return age;
}

export function fmtPercent(rate: number | null | undefined, digits = 2): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—';
  return `${(rate * 100).toFixed(digits)}%`;
}

/** 元 → "12.5万" / "1.2亿" */
export function toWan(yuan: number): string {
  if (Math.abs(yuan) >= 1e8) return `${(yuan / 1e8).toFixed(2)}亿`;
  if (Math.abs(yuan) >= 1e4) return `${(yuan / 1e4).toFixed(1)}万`;
  return `${Math.round(yuan)}`;
}

/** 元 → "¥12.5万"（图表 Y 轴用） */
export function fmtYuanShort(yuan: number): string {
  if (Math.abs(yuan) >= 1e8) return `¥${(yuan / 1e8).toFixed(1)}亿`;
  if (Math.abs(yuan) >= 1e4) return `¥${(yuan / 1e4).toFixed(1)}万`;
  return `¥${Math.round(yuan)}`;
}

export function parseTags(tags: string): string[] {
  try {
    const arr = JSON.parse(tags) as unknown;
    return Array.isArray(arr) ? arr.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}
