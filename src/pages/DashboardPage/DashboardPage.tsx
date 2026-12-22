// 工作台（保鉴 2.0 · 首页）：问候头 + 小保吉祥物 → 渐变「今日待办」大卡 → 三快捷胶囊
// → 单行提醒条（按天可关）→ 最近案例单卡（最多 3 行）→ 一行合规。
// 去掉旧版进度双卡与指南双卡，只保留「今天要做什么」。
// EXPORTS: default DashboardPage
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from '@/stores/app-store';
import { todayISO } from '@/lib/date';
import { buildDisclosureChecklist } from '@/domain/disclosure';
import { AppBar, Mascot } from '@/components/app';
import { ConclusionBadge } from '@/components/shared/ConclusionBadge';
import { conclusionAvatarClass } from '@/components/shared/conclusionTone';
import { CountUp } from '@/components/ui/count-up';
import { AnimatedEmpty, EASE_OUT } from '@/components/motion';
import { fmtDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { usePref } from '@/lib/prefs';
import { cn } from '@/lib/utils';
import {
  IcArrowRight,
  IcChecklist,
  IcChevronRight,
  IcClose,
  IcHistory,
  IcPlusRing,
  IcShield,
  TabCase,
} from '@/components/icons';

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function greetingOf(h: number) {
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const cases = useAppStore((s) => s.data.cases);
  const assessments = useAppStore((s) => s.data.assessments);
  const followups = useAppStore((s) => s.data.followups);
  const docs = useAppStore((s) => s.data.docs);

  const activeCases = useMemo(() => cases.filter((c) => c.status !== 'archived'), [cases]);

  // 提示条关闭状态：按天记录，第二天自动重新出现
  const [dismissedRaw, setDismissedRaw] = usePref<string>('dashboard.notice.dismissed.v1', '{}');
  const dismissed = useMemo<Record<string, string>>(() => {
    try {
      return JSON.parse(dismissedRaw) as Record<string, string>;
    } catch {
      return {};
    }
  }, [dismissedRaw]);
  const today = todayISO();
  const dismissNotice = (id: string) => {
    haptic();
    setDismissedRaw(JSON.stringify({ ...dismissed, [id]: today }));
  };

  const dueFollowupCount = useMemo(() => {
    const t = todayISO();
    return followups.filter((f) => !f.done && f.due_date && f.due_date <= t).length;
  }, [followups]);

  /** 待补关键告知：还没评估完、且关键告知有缺口的案例数 */
  const pendingDisclosureCount = useMemo(() => {
    return activeCases.filter((c) => {
      const items = buildDisclosureChecklist(c, docs.filter((d) => d.case_id === c.id));
      return items.some((i) => !i.filled && i.critical);
    }).length;
  }, [activeCases, docs]);

  const recent = useMemo(
    () => [...activeCases].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 3),
    [activeCases],
  );

  const latestByCase = useMemo(() => {
    const m = new Map<string, (typeof assessments)[number]>();
    for (const a of [...assessments].sort((x, y) => y.created_at.localeCompare(x.created_at))) {
      if (!m.has(a.case_id)) m.set(a.case_id, a);
    }
    return m;
  }, [assessments]);

  const todoCount = pendingDisclosureCount + dueFollowupCount;
  const todoTarget = pendingDisclosureCount > 0 ? '/cases' : dueFollowupCount > 0 ? '/history' : '/cases';

  const notices = useMemo(() => {
    const list: { id: string; text: string; action: string; to: string; tone: 'amber' | 'violet' }[] = [];
    if (dueFollowupCount > 0) {
      list.push({ id: 'followup', text: `${dueFollowupCount} 项复查已到期，建议重新评估`, action: '去重评', to: '/history', tone: 'amber' });
    }
    if (pendingDisclosureCount > 0) {
      list.push({ id: 'disclosure', text: `${pendingDisclosureCount} 份案例缺关键告知，结论会被降级`, action: '去补充', to: '/cases', tone: 'amber' });
    }
    if (cases.length === 0) {
      list.push({ id: 'first', text: '还没有案例，先录一份试试', action: '新建', to: '/cases/new', tone: 'violet' });
    }
    return list.filter((n) => dismissed[n.id] !== today);
  }, [dueFollowupCount, pendingDisclosureCount, cases.length, dismissed, today]);

  const go = (path: string) => { haptic(); navigate(path); };

  const now = new Date();
  const dateLabel = `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${WEEK[now.getDay()]}`;
  const greeting = greetingOf(now.getHours());

  const quickActions = [
    { label: '新建案例', icon: <IcPlusRing size={19} />, to: '/cases/new', primary: true },
    { label: '告知清单', icon: <IcChecklist size={19} />, to: '/cases', primary: false },
    { label: '评估历史', icon: <IcHistory size={19} />, to: '/history', primary: false },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <AppBar home />

      <div className="page-pad flex flex-col gap-4 pb-6 pt-1 lg:px-0">
        {/* 问候 + 小保吉祥物 */}
        <section className="relative flex items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-ink-faint">{dateLabel}</p>
            <h1 className="mt-1 text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] text-ink">
              {greeting}，
              <br />
              <span className="text-grad">今天核保看这里</span>
            </h1>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
              {todoCount > 0 ? `还有 ${todoCount} 件事项等你跟进` : '待办已清空，可以安心展业'}
            </p>
          </div>
          <div className="relative shrink-0">
            <div className="dot-grid absolute -right-1 -top-2 size-[92px] rounded-[28px] opacity-70" aria-hidden />
            <Mascot size={86} className="relative" />
          </div>
        </section>

        {/* 今日待办大卡 */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EASE_OUT }}
          whileTap={{ scale: 0.985 }}
          onClick={() => go(todoTarget)}
          className="today-card flex w-full items-center gap-4 text-left"
        >
          <span className="today-ring actuarial-num">
            <CountUp value={todoCount} />
          </span>
          <span className="relative z-[1] min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="text-[16px] font-bold">今日待办</span>
              <span className="today-pill">今天</span>
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="today-pill">待补告知 {pendingDisclosureCount}</span>
              <span className="today-pill">复查到期 {dueFollowupCount}</span>
            </span>
            <span className="mt-2 block text-[11.5px] opacity-80">
              {todoCount > 0 ? '点开查看需要处理的案例' : '暂无到期与缺资料事项'}
            </span>
          </span>
          <span className="today-arrow relative z-[1]">
            <IcArrowRight size={19} />
          </span>
        </motion.button>

        {/* 三快捷胶囊 */}
        <div className="grid grid-cols-3 gap-2.5">
          {quickActions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => go(a.to)}
              className={cn('quick-pill', a.primary && 'is-primary')}
            >
              {a.icon}
              <span>{a.label}</span>
            </button>
          ))}
        </div>

        {/* 单行提醒条（同屏只显示第一条，按天可关） */}
        <AnimatePresence initial={false}>
          {notices.slice(0, 1).map((n) => (
            <motion.div
              key={n.id}
              layout
              initial={{ opacity: 0, y: -8, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, x: 24, height: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="overflow-hidden"
            >
              <div className={cn('notice-bar', n.tone === 'violet' && 't-violet')}>
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-primary">
                  <IcShield size={15} />
                </span>
                <span className="min-w-0 flex-1 truncate">{n.text}</span>
                <button
                  type="button"
                  onClick={() => go(n.to)}
                  className="h-7 shrink-0 rounded-full bg-card px-2.5 text-[12px] font-semibold text-primary active:scale-[0.96]"
                >
                  {n.action}
                </button>
                <button
                  type="button"
                  aria-label="关闭提示"
                  onClick={() => dismissNotice(n.id)}
                  className="shrink-0 p-1 text-ink-faint active:scale-90"
                >
                  <IcClose size={14} />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {/* 最近案例（单卡，最多 3 行） */}
        <section>
          <div className="section-head">
            <h2 className="text-[15px] font-bold text-ink">最近案例</h2>
            <button
              type="button"
              onClick={() => go('/cases')}
              className="inline-flex items-center gap-0.5 text-[12px] font-medium text-primary active:opacity-70"
            >
              全部 <IcChevronRight size={13} />
            </button>
          </div>
          {recent.length === 0 ? (
            <div className="m-card">
              <AnimatedEmpty
                compact
                icon={<TabCase size={34} className="text-primary" />}
                title="还没有案例"
                desc="新建一个，录入疾病与投保计划即可发起评估。"
                action={(
                  <button
                    type="button"
                    onClick={() => go('/cases/new')}
                    className="cta-grad h-9 rounded-full px-4 text-[13px] font-semibold"
                  >
                    新建案例
                  </button>
                )}
              />
            </div>
          ) : (
            <div className="m-card overflow-hidden">
              {recent.map((c, i) => {
                const a = latestByCase.get(c.id);
                return (
                  <motion.button
                    key={c.id}
                    type="button"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: 0.04 + i * 0.05, ease: EASE_OUT }}
                    onClick={() => go(`/cases/${c.id}`)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-muted',
                      i > 0 && 'border-t border-border',
                    )}
                  >
                    <span className={a ? conclusionAvatarClass(a.conclusion) : 'avatar-tone t-violet'}>
                      {c.applicant_name.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[14.5px] font-bold text-ink">{c.applicant_name}</span>
                        {a ? <ConclusionBadge conclusion={a.conclusion} /> : <span className="tag-pill t-amber">待评估</span>}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
                        {c.disease_name} · {c.apply_product || '未选险种'}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-faint">{fmtDate(c.updated_at)} 更新</span>
                    </span>
                    <IcChevronRight size={16} className="shrink-0 text-ink-faint" />
                  </motion.button>
                );
              })}
            </div>
          )}
        </section>

        {/* 合规一行 */}
        <p className="flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-ink-faint">
          <IcShield size={13} className="mt-0.5 shrink-0" />
          评估结论仅供展业沟通参考，正式核保结论以保险公司出具文件为准。
        </p>
      </div>
    </div>
  );
}