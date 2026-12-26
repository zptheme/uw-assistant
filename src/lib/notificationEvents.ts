// 系统通知的点击 / 快捷动作处理：冷启动由 MainActivity 转发，暖启动由通知插件 onAction 触发。
// 统一在这里处理「点通知打开案例」「已处理 / 延后 7 天」与撤销提示。
// EXPORTS: parseNativeNotificationPayload, parsePluginAction, applyFollowupAction, type NotificationTapPayload
import { toast } from 'sonner';
import { useAppStore } from '@/stores/app-store';
import { addDaysISO } from './date';
import { dismissFollowupNotification, isFollowupNotificationId, readNotificationPayload } from './notify';

export interface NotificationTapPayload {
  actionId: string;
  followupId: string;
  caseId: string;
  route: string;
  count?: number;
  notificationId?: number;
}

function toPayload(
  actionId: string,
  extra: Record<string, unknown> | undefined | null,
  notificationId?: number,
): NotificationTapPayload | null {
  const normAction = actionId || 'tap';

  // 优先用通知里附带的 extra；缺失时按通知 id 回查 WebView 本地记录的载荷
  let followupId = typeof extra?.followupId === 'string' ? extra.followupId : '';
  let caseId = typeof extra?.caseId === 'string' ? extra.caseId : '';
  let route = typeof extra?.route === 'string' ? extra.route : caseId ? `/cases/${caseId}` : '';
  let count = typeof extra?.count === 'number' ? extra.count : undefined;

  if ((!followupId && !route) && typeof notificationId === 'number' && isFollowupNotificationId(notificationId)) {
    const saved = readNotificationPayload(notificationId);
    if (saved) {
      followupId = saved.followupId;
      caseId = saved.caseId;
      route = saved.route;
      count = saved.count;
    } else {
      // 映射缺失（例如清过本地数据）：点击仍打开提醒面板，避免无反应
      route = '__notifications__';
    }
  }

  if (!route && !followupId) return null;
  return {
    actionId: normAction,
    followupId,
    caseId,
    route,
    count,
    notificationId,
  };
}

/** 冷启动载荷：{ actionId, notificationId, notification: { extra: {...}, id } } */
export function parseNativeNotificationPayload(raw: string): NotificationTapPayload | null {
  try {
    const obj = JSON.parse(raw) as {
      actionId?: string;
      notificationId?: number;
      notification?: { id?: number; extra?: Record<string, unknown>; data?: Record<string, unknown> } | null;
    };
    const id = typeof obj.notification?.id === 'number'
      ? obj.notification.id
      : typeof obj.notificationId === 'number'
        ? obj.notificationId
        : undefined;
    const extra = obj.notification?.extra ?? (obj.notification?.data as Record<string, unknown> | undefined);
    return toPayload(obj.actionId ?? 'tap', extra, id);
  } catch {
    return null;
  }
}

/** 暖启动 onAction 事件里的 notification 可能直接带 extra，也可能包在 data 里 */
export function parsePluginAction(
  actionId: string,
  notification: { id?: number; extra?: Record<string, unknown>; data?: Record<string, string> } | null | undefined,
): NotificationTapPayload | null {
  const extra = notification?.extra ?? (notification?.data as Record<string, unknown> | undefined);
  return toPayload(actionId, extra, typeof notification?.id === 'number' ? notification.id : undefined);
}

/** 「已处理 / 延后 7 天」快捷动作，带撤销；同时清掉通知栏并让铃铛角标即时刷新 */
export function applyFollowupAction(actionId: string, followupId: string): boolean {
  if (!followupId || (actionId !== 'done' && actionId !== 'snooze')) return false;
  const store = useAppStore.getState();
  const f = store.data.followups.find((x) => x.id === followupId);
  if (!f) return false;

  if (actionId === 'done') {
    if (!f.done) {
      store.toggleFollowupDone(followupId);
      toast.success('已标记为已处理', {
        description: '复查提醒已从铃铛移除',
        action: { label: '撤销', onClick: () => useAppStore.getState().toggleFollowupDone(followupId) },
      });
    }
    void dismissFollowupNotification();
    return true;
  }

  // snooze：延后 7 天
  const prev = store.postponeFollowup(followupId, 7);
  if (prev) {
    toast.success('已延后 7 天', {
      description: `${prev} → ${addDaysISO(prev, 7)}`,
      action: { label: '撤销', onClick: () => useAppStore.getState().setFollowupDueDate(followupId, prev) },
    });
  }
  void dismissFollowupNotification();
  return true;
}