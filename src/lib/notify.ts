// 系统通知：Tauri notification 插件封装（Web 端降级为静默，不打扰）。
//
// 铁律：
//   ① **只有确实有到期提醒时才请求授权** —— 一进 App 就弹系统授权会把用户吓跑；
//   ② 按「当天 + 到期项 id」去重，同一天同一条只通知一次，避免每次启动都响；
//   ③ 所有调用不得抛异常到 UI —— 通知是锦上添花，失败静默。
//
// Android 8+ 必须指定高重要性渠道（High）才会弹横幅；默认渠道只有 Default 重要性，
// 只会进通知栏不弹横幅，所以这里显式建一个「复查提醒」渠道并挂上 channelId。
// EXPORTS: notifyDueFollowups, scheduleUpcomingFollowups, ensureNotificationChannel, clearScheduledFollowups,
//          dismissFollowupNotification, inQuietHours, NOTIFY_PREFS
import { dueFollowups, getSetting, repos, upsertSetting } from '@/db/repositories';
import { addDaysISO, todayISO, toLocalISODate } from './date';
import { isAndroid, isTauri } from './platform';
import { readPref } from './prefs';
import { maskName } from '@/domain/masking';
import type { IUwFollowup } from '@/data/types';

const DEDUP_KEY = 'followup_notified_days';
const CHANNEL_ID = 'followup_due';
const SUMMARY_NOTIFY_ID = 5101;
const SCHEDULE_ID_BASE = 5110;
const MAX_SCHEDULE_DAYS = 8;
const MAX_NOTIFY_LINES = 4;
const ACTION_TYPE_ID = 'followup-due-actions';

/** 通知相关偏好 key（设置页与通知逻辑共用） */
export const NOTIFY_PREFS = {
  enabled: 'notify.followups.enabled',
  quietEnabled: 'notify.quiet.enabled',
  quietStart: 'notify.quiet.start',
  quietEnd: 'notify.quiet.end',
} as const;

/**
 * 通知点击 / 快捷动作的载荷兜底映射：通知 id → { followupId, caseId, route, count }。
 * Android 通知插件的 Rust 桥接不会把 JS 的 sourceJson 透传给 Kotlin，
 * 所以系统点击意图里通常只有 NotificationId；这里在 WebView 本地留一份映射，
 * 冷启动由 MainActivity 把 id 转给 Web 后据此恢复完整载荷。
 */
const PAYLOAD_MAP_KEY = 'followup_notify_payloads';
const PAYLOAD_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const FOLLOWUP_NOTIFY_ID_MIN = 5101;
const FOLLOWUP_NOTIFY_ID_MAX = 5117;

export interface FollowupNotificationPayload {
  followupId: string;
  caseId: string;
  route: string;
  count: number;
}

export function rememberNotificationPayload(id: number, payload: FollowupNotificationPayload): void {
  try {
    const raw = window.localStorage.getItem(PAYLOAD_MAP_KEY);
    const map = raw ? JSON.parse(raw) as Record<string, FollowupNotificationPayload & { at?: number }> : {};
    const now = Date.now();
    for (const [k, v] of Object.entries(map)) {
      if (!v || !v.at || now - v.at > PAYLOAD_MAX_AGE_MS) delete map[k];
    }
    const keys = Object.keys(map);
    if (keys.length >= 30) {
      keys.sort((a, b) => (map[a]?.at ?? 0) - (map[b]?.at ?? 0));
      for (const k of keys.slice(0, keys.length - 29)) delete map[k];
    }
    map[String(id)] = { ...payload, at: now };
    window.localStorage.setItem(PAYLOAD_MAP_KEY, JSON.stringify(map));
  } catch {
    // 本地存储不可用时忽略，点击仍可按固定 id 打开提醒面板
  }
}

export function readNotificationPayload(id: number): FollowupNotificationPayload | null {
  try {
    const raw = window.localStorage.getItem(PAYLOAD_MAP_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, FollowupNotificationPayload & { at?: number }>;
    const hit = map[String(id)];
    if (!hit) return null;
    if (hit.at && Date.now() - hit.at > PAYLOAD_MAX_AGE_MS) return null;
    return { followupId: hit.followupId ?? '', caseId: hit.caseId ?? '', route: hit.route ?? '', count: hit.count ?? 0 };
  } catch {
    return null;
  }
}

export function isFollowupNotificationId(id: number): boolean {
  return id >= FOLLOWUP_NOTIFY_ID_MIN && id <= FOLLOWUP_NOTIFY_ID_MAX;
}

/** 通知去重表：{ 'YYYY-MM-DD': ['followupId', ...] }，只留最近 7 天 */
function readDedup(): Record<string, string[]> {
  try {
    return getSetting<Record<string, string[]>>(DEDUP_KEY, {});
  } catch {
    return {};
  }
}

function writeDedup(today: string, ids: string[]): void {
  const dedup = readDedup();
  const done = new Set(dedup[today] ?? []);
  for (const id of ids) done.add(id);
  dedup[today] = Array.from(done);
  const days = Object.keys(dedup).sort().slice(-7);
  const trimmed: Record<string, string[]> = {};
  for (const d of days) trimmed[d] = dedup[d];
  upsertSetting(DEDUP_KEY, trimmed);
}

/** 是否处于静默时段（跨零点也正确） */
export function inQuietHours(now = new Date()): boolean {
  if (!readPref(NOTIFY_PREFS.quietEnabled, false)) return false;
  const start = readPref(NOTIFY_PREFS.quietStart, '21:00');
  const end = readPref(NOTIFY_PREFS.quietEnd, '08:00');
  const toMin = (v: string): number => {
    const [h, m] = v.split(':').map((x) => Number(x));
    if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
    return h * 60 + m;
  };
  const s = toMin(start);
  const e = toMin(end);
  if (s < 0 || e < 0 || s === e) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

/** Android 8+ 建高重要性渠道（幂等：同 id 重复创建不会改已有设置，但首次安装会生效） */
export async function ensureNotificationChannel(): Promise<void> {
  if (!isTauri() || !isAndroid()) return;
  try {
    const plugin = await import('@tauri-apps/plugin-notification');
    await plugin.createChannel({
      id: CHANNEL_ID,
      name: '复查提醒',
      description: '复查到期提醒，到期当天提醒一次',
      importance: plugin.Importance.High,
      visibility: plugin.Visibility.Private,
      vibration: true,
      lights: true,
      // Kotlin Channel 字段名是 lightsColor（TS 类型里误写成 lightColor），运行时必须传 lightsColor
      lightsColor: '#5B64F6',
    } as unknown as Parameters<typeof plugin.createChannel>[0]);
    await plugin.registerActionTypes([
      {
        id: ACTION_TYPE_ID,
        actions: [
          { id: 'done', title: '已处理' },
          { id: 'snooze', title: '延后 7 天' },
        ],
      },
    ]);
  } catch {
    // 旧系统或桌面端不支持渠道，静默降级
  }
}

async function ensurePermission(plugin: typeof import('@tauri-apps/plugin-notification')): Promise<boolean> {
  let granted = await plugin.isPermissionGranted();
  if (!granted) granted = (await plugin.requestPermission()) === 'granted';
  return granted;
}

function displayName(caseId: string): { name: string; disease: string } {
  try {
    const c = repos.cases.get(caseId);
    if (!c) return { name: '客户', disease: '' };
    const mask = readPref('maskNames', true);
    return { name: mask ? maskName(c.applicant_name) : c.applicant_name, disease: c.disease_name };
  } catch {
    return { name: '客户', disease: '' };
  }
}

function describeFollowups(items: IUwFollowup[]): { lines: string[]; body: string } {
  const lines = items.slice(0, MAX_NOTIFY_LINES).map((f) => {
    const { name, disease } = displayName(f.case_id);
    return `${name} · ${disease || '复查'}（${f.due_date}）`;
  });
  if (items.length > MAX_NOTIFY_LINES) lines.push(`等 ${items.length} 项`);
  const body = items.length === 1
    ? `${lines[0]} 今日到期，请及时处理${items[0].note ? `：${items[0].note.slice(0, 30)}` : ''}`
    : `今日 ${items.length} 项复查到期：${lines.slice(0, 2).join('；')}${items.length > 2 ? ' 等' : ''}`;
  return { lines, body };
}

function dispatchInAppBanner(items: IUwFollowup[]): void {
  if (typeof window === 'undefined' || items.length === 0) return;
  const first = items[0];
  window.dispatchEvent(new CustomEvent('uw:notice-banner', {
    detail: {
      count: items.length,
      title: items.length === 1 ? '复查今日到期' : `今日 ${items.length} 项复查到期`,
      body: describeFollowups(items).body,
      followupId: first.id,
      caseId: first.case_id,
    },
  }));
}

/**
 * 检查并发送到期提醒（App ready 后调用一次即可）。
 * 返回实际通知条数；Web / 未授权 / 无到期项均为 0。
 */
export async function notifyDueFollowups(): Promise<number> {
  if (!isTauri()) return 0;
  try {
    if (!readPref(NOTIFY_PREFS.enabled, true)) return 0;

    // 先查有无到期项：没有就直接返回，绝不触发授权弹窗
    const today = todayISO();
    const due = dueFollowups(today);
    if (due.length === 0) return 0;

    const dedup = readDedup();
    const todayDone = new Set(dedup[today] ?? []);
    const fresh = due.filter((f) => !todayDone.has(f.id));
    if (fresh.length === 0) return 0;

    // 静默时段：不弹横幅也不标记已通知，等时段结束后再提醒
    if (inQuietHours()) return 0;

    const plugin = await import('@tauri-apps/plugin-notification');
    await ensureNotificationChannel();
    const granted = await ensurePermission(plugin);

    if (!granted) {
      // 系统权限被拒：至少用应用内横幅提醒一次，并把当日去重记上避免反复弹
      dispatchInAppBanner(fresh);
      writeDedup(today, fresh.map((f) => f.id));
      return 0;
    }

    const { lines, body } = describeFollowups(fresh);
    const single = fresh.length === 1 ? fresh[0] : null;
    const route = single ? `/cases/${single.case_id}` : '/cases';
    const extra = {
      kind: 'followup',
      followupId: single?.id ?? '',
      caseId: single?.case_id ?? '',
      route,
      count: fresh.length,
    };
    rememberNotificationPayload(SUMMARY_NOTIFY_ID, {
      followupId: single?.id ?? '',
      caseId: single?.case_id ?? '',
      route: single ? route : '__notifications__',
      count: fresh.length,
    });

    // 插件声明返回 void，实际是 Promise；单条失败不影响其他
    try {
      await Promise.resolve(plugin.sendNotification({
        id: SUMMARY_NOTIFY_ID,
        channelId: CHANNEL_ID,
        title: fresh.length === 1 ? '复查提醒' : `复查提醒 · 今日 ${fresh.length} 项`,
        body,
        largeBody: body,
        inboxLines: fresh.length > 1 ? lines : undefined,
        summary: fresh.length > 1 ? `共 ${fresh.length} 项复查到期` : undefined,
        visibility: plugin.Visibility.Private,
        autoCancel: true,
        extra,
        // 插件点击事件依赖 sourceJson 找回参数，显式带上确保冷/暖启动都能拿到 extra
        sourceJson: JSON.stringify({ title: fresh.length === 1 ? '复查提醒' : `复查提醒 · 今日 ${fresh.length} 项`, body, extra }),
        actionTypeId: single ? ACTION_TYPE_ID : undefined,
      } as Parameters<typeof plugin.sendNotification>[0]));
    } catch {
      // 单条失败不影响其他
    }

    // 记录已通知（写库）：按天去重
    writeDedup(today, fresh.map((f) => f.id));

    // 授权成功也安排未来 30 天的到期提醒（App 不在前台也能按时弹）
    void scheduleUpcomingFollowups();
    return fresh.length;
  } catch {
    return 0;
  }
}

/**
 * 预排未来到期提醒：Android 用 AlarmManager 定时通知，App 不在前台也会弹。
 * 只对已授权用户生效（不会为了未来提醒再弹权限框）。
 */
export async function scheduleUpcomingFollowups(): Promise<void> {
  if (!isTauri() || !isAndroid()) return;
  try {
    if (!readPref(NOTIFY_PREFS.enabled, true)) return;
    const plugin = await import('@tauri-apps/plugin-notification');
    if (!(await plugin.isPermissionGranted())) return;

    const today = todayISO();
    const maxDate = addDaysISO(today, 30);
    const upcoming = repos.followups
      .list()
      .filter((f) => !f.done && f.due_date && f.due_date > today && f.due_date <= maxDate);
    const byDate = new Map<string, IUwFollowup[]>();
    for (const f of upcoming) {
      const arr = byDate.get(f.due_date) ?? [];
      arr.push(f);
      byDate.set(f.due_date, arr);
    }
    const dates = Array.from(byDate.keys()).sort().slice(0, MAX_SCHEDULE_DAYS);

    // 先清掉旧的预排提醒，避免重复或已处理项还弹
    const pending = await plugin.pending().catch(() => []);
    const ourIds = pending
      .filter((p) => p.id >= SCHEDULE_ID_BASE && p.id < SCHEDULE_ID_BASE + MAX_SCHEDULE_DAYS)
      .map((p) => p.id);
    if (ourIds.length > 0) await plugin.cancel(ourIds).catch(() => {});

    await ensureNotificationChannel();
    for (let i = 0; i < dates.length; i += 1) {
      const date = dates[i];
      const items = byDate.get(date) ?? [];
      const [y, m, d] = date.split('-').map((x) => Number(x));
      const when = new Date(y, m - 1, d, 9, 0, 0, 0);
      if (when.getTime() <= Date.now()) continue;
      const { lines, body } = describeFollowups(items);
      const single = items.length === 1 ? items[0] : null;
      const route = single ? `/cases/${single.case_id}` : '/cases';
      const notifyId = SCHEDULE_ID_BASE + i;
      rememberNotificationPayload(notifyId, {
        followupId: single?.id ?? '',
        caseId: single?.case_id ?? '',
        route: single ? route : '__notifications__',
        count: items.length,
      });
      try {
        await Promise.resolve(plugin.sendNotification({
          id: notifyId,
          channelId: CHANNEL_ID,
          title: items.length === 1 ? '复查提醒' : `复查提醒 · 今日 ${items.length} 项`,
          body,
          largeBody: body,
          inboxLines: items.length > 1 ? lines : undefined,
          summary: items.length > 1 ? `共 ${items.length} 项复查到期` : undefined,
          visibility: plugin.Visibility.Private,
          autoCancel: true,
          actionTypeId: single ? ACTION_TYPE_ID : undefined,
          sourceJson: JSON.stringify({
            title: items.length === 1 ? '复查提醒' : `复查提醒 · 今日 ${items.length} 项`,
            body,
            extra: {
              kind: 'followup',
              followupId: single?.id ?? '',
              caseId: single?.case_id ?? '',
              route,
              count: items.length,
            },
          }),
          extra: {
            kind: 'followup',
            followupId: single?.id ?? '',
            caseId: single?.case_id ?? '',
            route,
            count: items.length,
          },
          schedule: plugin.Schedule.at(when, false, true),
        } as Parameters<typeof plugin.sendNotification>[0]));
      } catch {
        // 单个日期调度失败不影响其他
      }
    }
  } catch {
    // 调度失败不影响应用内提醒
  }
}

/** 取消所有已预排的未来复查提醒（关闭通知开关时用） */
export async function clearScheduledFollowups(): Promise<void> {
  if (!isTauri() || !isAndroid()) return;
  try {
    const plugin = await import('@tauri-apps/plugin-notification');
    const pending = await plugin.pending().catch(() => []);
    const ourIds = pending
      .filter((p) => p.id >= SCHEDULE_ID_BASE && p.id < SCHEDULE_ID_BASE + MAX_SCHEDULE_DAYS)
      .map((p) => p.id);
    if (ourIds.length > 0) await plugin.cancel(ourIds).catch(() => {});
  } catch {
    // 静默
  }
}

/** 取消当天汇总通知（用户点「已处理 / 延后」后清掉通知栏与铃铛） */
export async function dismissFollowupNotification(): Promise<void> {
  if (!isTauri()) return;
  try {
    const plugin = await import('@tauri-apps/plugin-notification');
    await plugin.removeActive([{ id: SUMMARY_NOTIFY_ID }]).catch(() => {});
    await plugin.cancel([SUMMARY_NOTIFY_ID]).catch(() => {});
  } catch {
    // 静默
  }
}

/** 供设置/测试使用的当前日期字符串 */
export function localToday(): string {
  return toLocalISODate(new Date());
}