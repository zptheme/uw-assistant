// 系统通知：Tauri notification 插件封装（Web 端降级为静默，不打扰）。
//
// 铁律（与智能展业系统同口径）：
//   ① **只有确实有到期提醒时才请求授权** —— 一进 App 就弹系统授权会把用户吓跑；
//   ② 按「当天 + 到期项 id」去重，同一天同一条只通知一次，避免每次启动都响；
//   ③ 所有调用不得抛异常到 UI —— 通知是锦上添花，失败静默。
// EXPORTS: notifyDueFollowups

import { dueFollowups, upsertSetting } from '@/db/repositories';
import { getSetting } from '@/db/repositories';
import { todayISO } from './date';
import { isTauri } from './platform';

const DEDUP_KEY = 'followup_notified_days';
const MAX_NOTIFY = 3;

/** 通知去重表：{ 'YYYY-MM-DD': ['followupId', ...] }，只留最近 7 天 */
function readDedup(): Record<string, string[]> {
  try {
    return getSetting<Record<string, string[]>>(DEDUP_KEY, {});
  } catch {
    return {};
  }
}

/**
 * 检查并发送到期提醒（App ready 后调用一次即可）。
 * 返回实际通知条数；Web / 未授权 / 无到期项均为 0。
 */
export async function notifyDueFollowups(): Promise<number> {
  if (!isTauri()) return 0;
  try {
    // 先查有无到期项：没有就直接返回，绝不触发授权弹窗
    const today = todayISO();
    const due = dueFollowups(today);
    if (due.length === 0) return 0;

    const dedup = readDedup();
    const todayDone = new Set(dedup[today] ?? []);
    const fresh = due.filter((f) => !todayDone.has(f.id));
    if (fresh.length === 0) return 0;

    const plugin = await import('@tauri-apps/plugin-notification');
    let granted = await plugin.isPermissionGranted();
    if (!granted) {
      // requestPermission() 返回 'granted' | 'denied' | 'prompt' 字符串，不是布尔值
      granted = (await plugin.requestPermission()) === 'granted';
    }
    if (!granted) return 0;

    const targets = fresh.slice(0, MAX_NOTIFY);
    for (const f of targets) {
      // 插件声明返回 void，实际是 Promise；单条失败不影响其他
      Promise.resolve(
        plugin.sendNotification({
          title: '复查提醒',
          body: `有一项核保复查今日到期，请及时处理${f.note ? `：${f.note.slice(0, 40)}` : ''}`,
        }),
      ).catch(() => { /* 单条失败不影响其他 */ });
    }
    // 记录已通知（写库）：按天去重
    dedup[today] = [...todayDone, ...targets.map((f) => f.id)];
    const days = Object.keys(dedup).sort().slice(-7);
    const trimmed: Record<string, string[]> = {};
    for (const d of days) trimmed[d] = dedup[d];
    upsertSetting(DEDUP_KEY, trimmed);
    return targets.length;
  } catch {
    return 0;
  }
}
