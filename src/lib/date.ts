// 日期口径统一：全项目凡是「按天」比较的地方都必须用本地时区的 YYYY-MM-DD
//
// 为什么不能直接用 toISOString().slice(0, 10)：
//  它返回的是 **UTC** 日期。在 UTC+8 的 00:00~08:00 之间，UTC 日期比本地日期**早一天**。
//  本项目大量日期计算（daysAgo / daysUntil / startOfToday）都按**本地零点**对齐，
//  两者混用会让「今天」在凌晨时段被判成「昨天」——
//  表现为：今日必办队列差一天、提醒早/晚触发一天、跟进日期写入错天。
//
// 用法：
//   todayISO()                    今天
//   toLocalISODate(date)          任意 Date 的本地日期
//   addDaysISO(iso, n)            在 ISO 日期上加减天数（纯字符串→日期→日期，避开时区）
//   diffDaysISO(a, b)             两个 ISO 日期相差几天（按本地零点，不受 UTC 影响）
//
// EXPORTS: todayISO, toLocalISODate, addDaysISO, diffDaysISO, startOfLocalDay, localDayStartMs,
//          parseValidISODate, toIsoDateOrEmpty
const DAY = 86400000;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 本地时区的 YYYY-MM-DD */
export function toLocalISODate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * 今天的本地日期（YYYY-MM-DD）。
 * 传 nowMs 时按该时刻取「今天」——派生计算要把「现在戳」传进来，跨天才会自动进位；
 * 不传则取当下（仅在确定不需要随数据/心跳重算的场景用）。
 */
export function todayISO(nowMs?: number): string {
  return toLocalISODate(nowMs ? new Date(nowMs) : new Date());
}

/** 本地零点的 Date（用于按天对齐） */
export function startOfLocalDay(nowMs: number): Date {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** 本地零点的毫秒时间戳 */
export function localDayStartMs(nowMs: number): number {
  return startOfLocalDay(nowMs).getTime();
}

/** 在 ISO 日期上加减天数，返回新的 ISO 日期（跨月/跨年由 Date 处理） */
export function addDaysISO(isoDate: string, days: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(base.getTime())) return isoDate;
  return toLocalISODate(new Date(base.getTime() + days * DAY));
}

/**
 * 两个 ISO 日期相差几天（b − a），按本地零点计算。
 * 无效输入返回 null。这是全项目「过了几天」的唯一口径，避免各处重复实现时区敏感算法。
 */
export function diffDaysISO(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b) return null;
  const ta = new Date(`${a.slice(0, 10)}T00:00:00`).getTime();
  const tb = new Date(`${b.slice(0, 10)}T00:00:00`).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null;
  return Math.round((tb - ta) / DAY);
}

/**
 * 宽松解析日期字符串：拿不到有效日期就返回 null。
 *
 * 为什么需要它：外部数据（Excel/CSV 导入、手工输入）里出现「29353.0004」「无」「-」这类值时，
 * `parseISO` 会给出 Invalid Date，随后 `format()` 会抛 RangeError 把整个页面打崩
 * （提醒中心就曾因为一条脏生日整页报错）。凡是解析**外部来源**的日期，一律走这个函数。
 */
export function parseValidISODate(v: string | null | undefined): Date | null {
  if (!v) return null;
  const raw = String(v).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 入库前的日期清洗：不是合法 YYYY-MM-DD 就返回 ''（宁可为空，也不把脏值写进库） */
export function toIsoDateOrEmpty(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  return parseValidISODate(String(v)) ? String(v).trim().slice(0, 10) : '';
}