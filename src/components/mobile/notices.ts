// 待处理提醒的单一数据源：标题栏铃铛角标与「提醒」面板共用。
// 三类：① 复查到期（含逾期）② 非归档案例缺关键告知 ③ 系统配置提醒（如尚未配置 AI 模型）。
// 页内不再放重复提醒条；已读记录存 SQLite 偏好 notify.read.v1。
// EXPORTS: useNoticeItems, type NoticeItem, type NoticeKind
import * as React from 'react';
import { useAppStore } from '@/stores/app-store';
import { buildDisclosureChecklist } from '@/domain/disclosure';
import { maskName } from '@/domain/masking';
import { todayISO } from '@/lib/date';
import { usePref } from '@/lib/prefs';
import { hasAiModel } from '@/services/aiChat';
import { AI_CONFIG_EVENT } from '@/services/aiConfig';

export type NoticeKind = 'followup' | 'disclosure' | 'system';

export interface NoticeItem {
  id: string;
  kind: NoticeKind;
  title: string;
  desc: string;
  meta: string;
  to: string;
}

function dayDiff(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO}T00:00:00`).getTime();
  const b = new Date(`${toISO}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

// AI 模型配置保存后会派发事件；用外部订阅让配置提醒与角标即时出现/消失
function subscribeAiConfig(cb: () => void): () => void {
  window.addEventListener(AI_CONFIG_EVENT, cb);
  return () => window.removeEventListener(AI_CONFIG_EVENT, cb);
}

export function useNoticeItems() {
  const ready = useAppStore((s) => s.ready);
  const cases = useAppStore((s) => s.data.cases);
  const docs = useAppStore((s) => s.data.docs);
  const followups = useAppStore((s) => s.data.followups);
  const mask = useAppStore((s) => s.uiMaskNames);

  const [readRaw, setReadRaw] = usePref<string>('notify.read.v1', '[]');
  const aiConfigured = React.useSyncExternalStore(subscribeAiConfig, hasAiModel, () => true);
  const readSet = React.useMemo<Set<string>>(() => {
    try {
      const arr = JSON.parse(readRaw);
      return new Set(Array.isArray(arr) ? (arr as string[]) : []);
    } catch {
      return new Set();
    }
  }, [readRaw]);

  const allItems = React.useMemo<NoticeItem[]>(() => {
    const out: NoticeItem[] = [];
    const today = todayISO();
    const byId = new Map(cases.map((c) => [c.id, c]));
    const nameOf = (n: string) => (mask ? maskName(n) : n);

    const due = followups
      .filter((f) => !f.done && f.due_date && f.due_date <= today)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    for (const f of due) {
      const c = byId.get(f.case_id);
      if (!c) continue;
      const late = dayDiff(f.due_date, today);
      out.push({
        id: `f:${f.id}`,
        kind: 'followup',
        title: `复查到期：${nameOf(c.applicant_name)}`,
        desc: `${c.disease_name} · 应于 ${f.due_date} 复查`,
        meta: late > 0 ? `已逾期 ${late} 天` : '今天到期',
        to: `/cases/${c.id}`,
      });
    }

    for (const c of cases) {
      if (c.status === 'archived') continue;
      const items = buildDisclosureChecklist(c, docs.filter((d) => d.case_id === c.id));
      const missing = items.filter((i) => i.critical && !i.filled);
      if (missing.length === 0) continue;
      out.push({
        id: `d:${c.id}`,
        kind: 'disclosure',
        title: `资料待补：${nameOf(c.applicant_name)}`,
        desc: `缺：${missing.slice(0, 2).map((m) => m.label).join('、')}${missing.length > 2 ? ` 等 ${missing.length} 项` : ''}`,
        meta: `${missing.length} 项关键告知`,
        to: `/cases/${c.id}#docs`,
      });
    }

    // 系统配置提醒：还没配 AI 模型时，只在铃铛里提示，页面顶部不再挂提示条
    if (ready && !aiConfigured) {
      out.push({
        id: 'sys:ai-model',
        kind: 'system',
        title: '尚未配置 AI 模型',
        desc: '问小保暂不可用；核保知识库检索不受影响',
        meta: '待配置',
        to: '/settings',
      });
    }
    return out;
  }, [cases, docs, followups, mask, ready, aiConfigured]);

  const unread = React.useMemo(() => allItems.filter((i) => !readSet.has(i.id)), [allItems, readSet]);

  const markRead = React.useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setReadRaw(JSON.stringify([...Array.from(readSet), ...ids].slice(-200)));
  }, [readSet, setReadRaw]);

  return { ready, allItems, unread, markRead };
}