// 评估历史（保鉴 2.0）：大标题 + 计数 → 结论分布条 → 结论胶囊 → 脱敏导出条 → 按天分组单卡行列表。
// 每条记录：结论着色头像 + 姓名·疾病 + 摘要 + 右侧结论徽章与时间，整行点进案例详情。
// 评估历史已移出底部 Tab，从工作台快捷胶囊 / 案例页进入。
// EXPORTS: default HistoryPage
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { can } from '@/lib/auth';
import { EASE_OUT } from '@/lib/motion';
import { AppBar } from '@/components/app';
import { AnimatedEmpty, FilterChips } from '@/components/motion';
import { ConclusionBar } from '@/components/shared/ConclusionBar';
import { ConclusionBadge } from '@/components/shared/ConclusionBadge';
import { conclusionAvatarClass } from '@/components/shared/conclusionTone';
import { Switch } from '@/components/ui/switch';
import { CONCLUSION_META, type UwConclusion } from '@/data/types';
import { exportRowsToCsv } from '@/lib/export';
import { maskValue } from '@/domain/masking';
import { fmtDateTime } from '@/lib/format';
import { todayISO } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { IcChevronRight, IcExport, IcHistory } from '@/components/icons';

/** 以本地日历日把 ISO 日期切成 今天 / 昨天 / M 月 D 日 */
function dayLabel(day: string): string {
  const today = todayISO();
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (day === today) return '今天';
  if (day === y) return '昨天';
  return `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8, 10))} 日`;
}

export default function HistoryPage() {
  const navigate = useNavigate();
  const role = useAppStore((s) => s.role);
  const cases = useAppStore((s) => s.data.cases);
  const assessments = useAppStore((s) => s.data.assessments);
  const uiMaskNames = useAppStore((s) => s.uiMaskNames);

  const [conclusion, setConclusion] = useState<'all' | UwConclusion>('all');
  const [mask, setMask] = useState(uiMaskNames);

  const caseById = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);
  const filtered = useMemo(() => {
    return assessments
      .filter((a) => (conclusion === 'all' ? true : a.conclusion === conclusion))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [assessments, conclusion]);

  /** 按天分组（已按时间倒序） */
  const groups = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const a of filtered) {
      const day = a.created_at.slice(0, 10);
      const arr = map.get(day);
      if (arr) arr.push(a); else map.set(day, [a]);
    }
    return [...map.entries()];
  }, [filtered]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assessments) map.set(a.conclusion, (map.get(a.conclusion) ?? 0) + 1);
    return map;
  }, [assessments]);

  const exportable = can(role, 'export');
  const nameOf = (n: string) => (mask ? maskValue('name', n) : n);

  const exportCsv = () => {
    const header = ['时间', '姓名', '疾病', '险种', '结论', '置信度', '来源', '摘要'];
    const rows = filtered.map((a) => {
      const kase = caseById.get(a.case_id);
      return [
        fmtDateTime(a.created_at),
        kase ? nameOf(kase.applicant_name) : '（案例已删除）',
        kase?.disease_name ?? '',
        kase?.apply_product ?? '',
        CONCLUSION_META[a.conclusion].label,
        a.confidence,
        a.ai_used ? `AI：${a.model_name}` : '本地规则',
        a.summary,
      ];
    });
    if (rows.length === 0) { toast.warning('当前筛选下没有可导出的记录'); return; }
    exportRowsToCsv(`核保评估记录-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
    toast.success(`已导出 ${rows.length} 条评估记录${mask ? '（已脱敏）' : ''}`);
  };

  return (
    <div className="page-fill">
      <AppBar title="评估历史" onBack={() => { haptic(); navigate('/'); }} />

      <div className="page-pad flex flex-1 flex-col gap-3 pt-2 lg:px-0">
        <div className="flex items-end justify-between gap-2 px-1">
          <div>
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-ink">评估历史</h1>
            <p className="mt-1 text-[12px] text-ink-faint">共 {assessments.length} 条 · 当前筛选 {filtered.length} 条</p>
          </div>
        </div>

        {/* 结论分布条：点色条即筛选（再点取消） */}
        {assessments.length > 0 && (
          <div className="m-card px-4 py-3.5">
            <ConclusionBar
              counts={counts as Map<UwConclusion, number>}
              total={assessments.length}
              active={conclusion}
              onSelect={(c) => setConclusion((cur) => (cur === c ? 'all' : c))}
            />
          </div>
        )}

        <FilterChips
          ariaLabel="结论筛选"
          value={conclusion}
          onChange={(v) => { haptic(); setConclusion(v as 'all' | UwConclusion); }}
          items={[
            { value: 'all', label: '全部', count: assessments.length },
            ...(Object.keys(CONCLUSION_META) as UwConclusion[]).map((c) => ({
              value: c,
              label: CONCLUSION_META[c].label,
              count: counts.get(c) ?? 0,
            })),
          ]}
        />

        {exportable && (
          <div className="m-card flex items-center gap-2.5 px-3.5 py-2.5">
            <span className="tile-ico is-sm is-grad" style={{ width: 34, height: 34, borderRadius: 11 }}>
              <IcExport size={17} />
            </span>
            <label className="flex flex-1 items-center gap-2 text-[13px] font-medium text-ink" htmlFor="history-mask">
              <ShieldCheck className="size-4 shrink-0 text-primary" />
              脱敏导出
              <span className="text-[11px] font-normal text-ink-faint">{filtered.length} 条</span>
            </label>
            <Switch id="history-mask" checked={mask} onCheckedChange={(v) => { haptic(); setMask(v); }} aria-label="脱敏导出" />
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary-soft px-3 text-[12.5px] font-semibold text-primary active:scale-[0.96]"
            >
              <IcExport size={14} /> 导出
            </button>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="m-card">
            <AnimatedEmpty
              compact
              icon={<IcHistory size={34} className="text-primary" />}
              title={assessments.length === 0 ? '还没有评估记录' : '没有符合条件的记录'}
              desc={assessments.length === 0 ? '打开一个案例，点「发起核保评估」即可产生第一条。' : '换个结论试试；要按姓名 / 疾病找，点右上角放大镜全局搜索。'}
            />
          </div>
        ) : (
          <div key={conclusion} className="flex flex-col gap-4">
            {groups.map(([day, list]) => (
              <section key={day}>
                <div className="mb-1.5 flex items-baseline justify-between px-1.5">
                  <h3 className="text-[12px] font-bold tracking-wide text-ink-soft">{dayLabel(day)}</h3>
                  <span className="text-[11px] text-ink-faint">{list.length} 条</span>
                </div>
                <div className="m-card overflow-hidden">
                  {list.map((a, i) => {
                    const kase = caseById.get(a.case_id);
                    const who = kase ? nameOf(kase.applicant_name) : '案例已删除';
                    const time = a.created_at.slice(11, 16);
                    return (
                      <motion.button
                        key={a.id}
                        type="button"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: Math.min(i * 0.03, 0.12), ease: EASE_OUT }}
                        className={cn(
                          'flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-muted disabled:opacity-70',
                          i > 0 && 'border-t border-border',
                        )}
                        onClick={() => kase && navigate(`/cases/${kase.id}`)}
                        disabled={!kase}
                      >
                        <span className={conclusionAvatarClass(a.conclusion)}>
                          {who.slice(0, 1)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-bold leading-tight text-ink">
                            {who}{kase ? ` · ${kase.disease_name}` : ''}
                          </span>
                          <span className="mt-1 block truncate text-[12px] text-ink-soft">{a.summary}</span>
                          <span className="mt-0.5 block truncate text-[11px] text-ink-faint">
                            {a.ai_used ? `AI：${a.model_name}` : '本地规则'} · 置信度 {a.confidence}
                            {kase ? ` · ${kase.apply_product}` : ''}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <ConclusionBadge conclusion={a.conclusion} />
                          <span className="text-[11px] tabular-nums text-ink-faint">{time}</span>
                        </span>
                        <IcChevronRight size={15} className="shrink-0 text-ink-faint" />
                      </motion.button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}