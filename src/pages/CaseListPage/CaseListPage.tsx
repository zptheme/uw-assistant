// 核保案例（保鉴 2.0）：左对齐大标题 + 计数 → 状态胶囊 → 险种 / 结论下拉 → 单卡行列表
// → 右下角悬浮渐变胶囊「＋ 新建案例」。无页内搜索框（顶栏放大镜 = 全局搜索）。
// EXPORTS: default CaseListPage
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { RotateCcw, Trash2 } from 'lucide-react';
import { EASE_OUT } from '@/lib/motion';
import { useAppStore } from '@/stores/app-store';
import { can } from '@/lib/auth';
import { AppBar } from '@/components/app';
import { AnimatedEmpty, AnimatedSelect, FilterChips } from '@/components/motion';
import { ConfirmDialog } from '@/components/shared';
import { ConclusionBadge } from '@/components/shared/ConclusionBadge';
import { conclusionAvatarClass } from '@/components/shared/conclusionTone';
import { CONCLUSION_META, type CaseStatus, type IUwCase, type UwConclusion } from '@/data/types';
import { fmtDate, fmtWan } from '@/lib/format';
import { maskName } from '@/domain/masking';
import { haptic } from '@/lib/haptics';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { IcChevronRight, IcPlusRing, TabCase } from '@/components/icons';

const STATUS_LABEL: Record<CaseStatus, string> = { draft: '待评估', done: '已评估', archived: '已归档' };
const STATUS_TABS: { key: 'all' | CaseStatus; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'draft', label: '待评估' },
  { key: 'done', label: '已评估' },
  { key: 'archived', label: '已归档' },
];

// 离开列表看详情再返回时保留上次筛选，不重置到「全部」
const listFilterMemory: {
  status: 'all' | CaseStatus;
  product: string;
  conclusion: 'all' | UwConclusion;
} = { status: 'all', product: 'all', conclusion: 'all' };

export default function CaseListPage() {
  const navigate = useNavigate();
  const role = useAppStore((s) => s.role);
  const cases = useAppStore((s) => s.data.cases);
  const assessments = useAppStore((s) => s.data.assessments);
  const deleteCase = useAppStore((s) => s.deleteCase);
  const restoreCase = useAppStore((s) => s.restoreCase);
  const maskNames = useAppStore((s) => s.uiMaskNames);

  const [status, setStatus] = useState<'all' | CaseStatus>(listFilterMemory.status);
  const [product, setProduct] = useState(listFilterMemory.product);
  const [conclusion, setConclusion] = useState<'all' | UwConclusion>(listFilterMemory.conclusion);
  const [pendingDelete, setPendingDelete] = useState<IUwCase | null>(null);

  useEffect(() => {
    listFilterMemory.status = status;
    listFilterMemory.product = product;
    listFilterMemory.conclusion = conclusion;
  }, [status, product, conclusion]);

  const lastAssessmentByCase = useMemo(() => {
    const m = new Map<string, UwConclusion>();
    for (const a of [...assessments].sort((x, y) => y.created_at.localeCompare(x.created_at))) {
      if (!m.has(a.case_id)) m.set(a.case_id, a.conclusion);
    }
    return m;
  }, [assessments]);

  const products = useMemo(() => {
    const set = new Set(cases.map((c) => c.apply_product).filter(Boolean));
    return ['all', ...set];
  }, [cases]);

  const filtered = useMemo(() => {
    return cases
      .filter((c) => {
        if (status !== 'all' && c.status !== status) return false;
        if (product !== 'all' && c.apply_product !== product) return false;
        if (conclusion !== 'all' && lastAssessmentByCase.get(c.id) !== conclusion) return false;
        return true;
      })
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [cases, status, product, conclusion, lastAssessmentByCase]);

  const editable = can(role, 'edit');
  const removable = can(role, 'remove');
  const count = (k: 'all' | CaseStatus) => (k === 'all' ? cases.length : cases.filter((c) => c.status === k).length);
  const draftCount = count('draft');

  const open = (id: string) => { haptic(); navigate(`/cases/${id}`); };
  const goNew = () => { haptic(); navigate('/cases/new'); };

  return (
    <div className="flex flex-1 flex-col">
      <AppBar title="核保案例" onBack={() => { haptic(); navigate('/'); }} />

      <div className="page-pad flex flex-1 flex-col gap-3 pt-2 lg:px-0">
        {/* 计数摘要（标题已在顶栏，页内不再重复大标题） */}
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-[12px] text-ink-faint">共 {cases.length} 份 · 待评估 {draftCount} 份</p>
          {(status !== 'all' || product !== 'all' || conclusion !== 'all') && (
            <span className="tag-pill t-violet">筛选出 {filtered.length} 份</span>
          )}
        </div>

        {/* 状态筛选：换行胶囊 + 弹簧高亮 */}
        <FilterChips
          ariaLabel="案例状态"
          value={status}
          onChange={(v) => { haptic(); setStatus(v as 'all' | CaseStatus); }}
          items={STATUS_TABS.map((t) => ({ value: t.key, label: t.label, count: count(t.key) }))}
        />

        <div className="flex items-center gap-2">
          <AnimatedSelect
            size="sm"
            ariaLabel="险种筛选"
            className="min-w-0 flex-1"
            value={product}
            onChange={(v) => setProduct(v)}
            options={products.map((p) => ({ value: p, label: p === 'all' ? '全部险种' : p }))}
          />
          <AnimatedSelect
            size="sm"
            ariaLabel="结论筛选"
            className="min-w-0 flex-1"
            value={conclusion}
            onChange={(v) => setConclusion(v as typeof conclusion)}
            options={[
              { value: 'all', label: '全部结论' },
              ...(Object.keys(CONCLUSION_META) as UwConclusion[]).map((c) => ({ value: c, label: CONCLUSION_META[c].label })),
            ]}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="m-card">
            <AnimatedEmpty
              compact
              icon={<TabCase size={34} className="text-primary" />}
              title={cases.length === 0 ? '还没有核保案例' : '没有符合条件的案例'}
              desc={cases.length === 0 ? '新建一个，录入疾病与投保计划即可发起评估。' : '换个筛选条件试试，或点右上角放大镜全局搜索。'}
              action={cases.length === 0 && editable ? (
                <button type="button" onClick={goNew} className="cta-grad h-9 rounded-full px-4 text-[13px] font-semibold">
                  新建案例
                </button>
              ) : undefined}
            />
          </div>
        ) : (
          /* 单卡行列表：结论着色头像 + 右侧徽章 + 箭头；删除 / 恢复为行尾独立圆钮 */
          <div key={`${status}|${product}|${conclusion}`} className="m-card overflow-hidden">
            {filtered.map((c, i) => {
              const lastConclusion = lastAssessmentByCase.get(c.id);
              const archived = c.status === 'archived';
              const name = maskNames ? maskName(c.applicant_name) : c.applicant_name;
              return (
                <motion.div
                  key={c.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: Math.min(i * 0.025, 0.15), ease: EASE_OUT }}
                  className={cn('flex items-center', i > 0 && 'border-t border-border', archived && 'opacity-60')}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-3.5 pr-1 text-left active:opacity-70"
                    onClick={() => open(c.id)}
                  >
                    <span className={lastConclusion ? conclusionAvatarClass(lastConclusion) : 'avatar-tone t-violet'}>
                      {name.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[15px] font-bold leading-tight text-ink">{name}</span>
                        {lastConclusion ? (
                          <ConclusionBadge conclusion={lastConclusion} />
                        ) : (
                          <span className={cn('tag-pill', archived ? 't-gray' : 't-amber')}>{STATUS_LABEL[c.status]}</span>
                        )}
                      </span>
                      <span className="mt-1 block truncate text-[12px] text-ink-soft">
                        {c.disease_name} · {c.apply_product || '未选险种'} · {fmtWan(c.apply_amount)}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-faint">{fmtDate(c.updated_at)} 更新</span>
                    </span>
                    <IcChevronRight size={16} className="shrink-0 text-ink-faint" />
                  </button>
                  {removable && (
                    archived ? (
                      <button
                        type="button"
                        aria-label="恢复案例"
                        className="mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-faint active:scale-90 active:text-primary"
                        onClick={() => { restoreCase(c.id); toast.success('已恢复'); }}
                      >
                        <RotateCcw className="size-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label="删除案例"
                        className="mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-ink-faint active:scale-90 active:text-destructive"
                        onClick={() => setPendingDelete(c)}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )
                  )}
                </motion.div>
              );
            })}
          </div>
        )}

        <p className="flex items-start gap-1.5 px-1 pb-1 text-[11px] leading-relaxed text-ink-faint">
          <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-full border border-current text-[0.5rem]">i</span>
          结论仅供展业沟通参考，正式核保以保险公司出具的承保结果为准。
        </p>

        {/* 右下角悬浮渐变胶囊（sticky 吸附底栏之上） */}
        {editable && (
          <div className="bottom-cta sticky flex justify-end">
            <button
              type="button"
              onClick={goNew}
              className="cta-grad inline-flex h-12 items-center gap-1.5 rounded-full px-5 text-[14px] font-bold"
            >
              <IcPlusRing size={19} />
              新建案例
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="删除核保案例？"
        description={`「${pendingDelete?.applicant_name ?? ''}」的病史资料与评估记录会一并移入回收站（彻底删除可在设置 → 数据管理完成）。`}
        confirmText="删除"
        destructive
        onOpenChange={(o) => { if (!o) setPendingDelete(null); }}
        onConfirm={() => { if (pendingDelete) { deleteCase(pendingDelete.id); toast.success('已移入回收站'); } setPendingDelete(null); }}
      />
    </div>
  );
}