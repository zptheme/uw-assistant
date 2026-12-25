// 案例详情（方向 A）：渐变头（返回 + 状态 + 编辑/归档）→ 浮起三格数据卡 → 告知信息 →
// 病史资料 → 发起评估 → 评估结果（理由与知识库依据可展开，结论可复制/分享）。
// EXPORTS: default CaseDetailPage
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle, Archive, ChevronDown, ChevronLeft, ChevronRight, Copy, ImageDown, Pencil, Plus, RefreshCw,
  ShieldAlert, ShieldCheck, Sparkles, Trash2, ArrowRight, BookOpen,
} from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { can } from '@/lib/auth';
import { getAiConfig } from '@/services/aiConfig';
import { entryLabel, usableEntries } from '@/domain/ai';
import { runAssessment } from '@/services/aiAssess';
import { readPref, writePref } from '@/lib/prefs';
import { uwDiseasesByIds, findSimilarAssessedCases, searchUwDiseases } from '@/db/repositories';
import { diseaseProfile } from '@/domain/diseaseProfile';
import {
  AppBar, IcoCaseDoc, IcoFolder,
} from '@/components/app';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmDialog, FormDialog } from '@/components/shared';
import { EmptyHint } from '@/components/shared/EmptyHint';
import { ConclusionBadge } from '@/components/shared/ConclusionBadge';
import { ConclusionDial } from '@/components/shared/ConclusionDial';
import { conclusionAvatarClass, conclusionToneText } from '@/components/shared/conclusionTone';
import { Mascot } from '@/components/app';
import { IcArrowRight, IcChevronRight, IcWechat, TabKnowledge } from '@/components/icons';
import InsightCard from '@/components/shared/InsightCard';
import DisclosureChecklist from '@/components/shared/DisclosureChecklist';
import SimilarCasesCard from '@/components/shared/SimilarCasesCard';
import FollowupCard from '@/components/shared/FollowupCard';
import { AnimatedSelect, SegmentedTabs } from '@/components/motion';
import type { UwEvidence } from '@/domain/assessment';
import { buildDisclosureChecklist } from '@/domain/disclosure';
import { rankSimilarCases, type SimilarCaseInput } from '@/domain/similarCases';
import { CONCLUSION_META, type IUwCaseDoc, type UwConclusion } from '@/data/types';
import { fmtDate, fmtDateTime, fmtWan } from '@/lib/format';
import { conclusionLayers, readEvidenceGap } from '@/domain/evidenceGuard';
import { maskName } from '@/domain/masking';
import { posterFileName, renderConclusionPoster, shareOrSavePoster } from '@/lib/poster';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { copyWithToast } from '@/lib/clipboard';
import { shareWithToast, buildShareText } from '@/lib/share';
import { haptic } from '@/lib/haptics';
import { EASE_OUT } from '@/lib/motion';

const DOC_KINDS = ['门诊病历', '住院病历', '检查报告', '手术记录', '体检报告', '其他'];
type DetailTab = 'overview' | 'docs' | 'assess';

export default function CaseDetailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const role = useAppStore((s) => s.role);
  const cases = useAppStore((s) => s.data.cases);
  const docs = useAppStore((s) => s.data.docs);
  const assessments = useAppStore((s) => s.data.assessments);
  const followups = useAppStore((s) => s.data.followups);
  const saveDoc = useAppStore((s) => s.saveDoc);
  const deleteDoc = useAppStore((s) => s.deleteDoc);
  const setCaseStatus = useAppStore((s) => s.setCaseStatus);
  const saveFollowup = useAppStore((s) => s.saveFollowup);
  const toggleFollowupDone = useAppStore((s) => s.toggleFollowupDone);
  const deleteFollowup = useAppStore((s) => s.deleteFollowup);
  const reviewAssessment = useAppStore((s) => s.reviewAssessment);
  const maskNames = useAppStore((s) => s.uiMaskNames);

  const [assessing, setAssessing] = useState(false);
  // 详情分三个分区（概览 / 资料 / 评估），不再把所有模块堆在一页
  const [tab, setTab] = useState<DetailTab>(() => (typeof window !== 'undefined' && window.location.hash === '#docs' ? 'docs' : 'overview'));
  const [useAi, setUseAi] = useState(true);
  // 可用的多条模型：评估前可切换，选择记在本机偏好里；没选过就用设置页标的默认模型
  const [pickedModelId, setPickedModelId] = useState('');
  const aiCfg = getAiConfig();
  const aiModels = usableEntries(aiCfg).map((e) => ({ id: e.id, label: entryLabel(e) }));
  const savedModelId = readPref<string>('assess.modelId.v1', '');
  const modelId = aiModels.some((m) => m.id === pickedModelId)
    ? pickedModelId
    : aiModels.some((m) => m.id === savedModelId)
      ? savedModelId
      : aiModels.find((m) => m.id === aiCfg.activeId)?.id ?? aiModels[0]?.id ?? '';
  const aiReady = aiModels.length > 0;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmAssess, setConfirmAssess] = useState(false);
  const [reviewDialog, setReviewDialog] = useState<{ open: boolean; status: 'ok' | 'revised' }>({ open: false, status: 'ok' });
  const [reviewNote, setReviewNote] = useState('');
  const [posterBusy, setPosterBusy] = useState(false);
  const [docDialog, setDocDialog] = useState<{ open: boolean; editing?: IUwCaseDoc }>({ open: false });
  const [docForm, setDocForm] = useState({ kind: DOC_KINDS[0], hospital: '', doc_date: '', diagnosis: '', summary: '' });
  const [docErrors, setDocErrors] = useState<string[]>([]);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [pendingDocDelete, setPendingDocDelete] = useState<IUwCaseDoc | null>(null);

  const kase = useMemo(() => cases.find((c) => c.id === id) ?? null, [cases, id]);
  const caseDocs = useMemo(() => docs.filter((d) => d.case_id === id).sort((a, b) => b.doc_date.localeCompare(a.doc_date)), [docs, id]);
  const caseAssessments = useMemo(
    () => assessments.filter((a) => a.case_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [assessments, id],
  );

  // 功能 3/4/5 的派生数据（全部在 early-return 之前，遵守 hooks 规则）
  const disclosureItems = useMemo(
    () => (kase ? buildDisclosureChecklist(kase, caseDocs) : []),
    [kase, caseDocs],
  );
  /** 依据缺口（决定是否要二次确认、结论会不会被降级） */
  const evidenceGap = useMemo(() => (kase ? readEvidenceGap(kase, caseDocs) : null), [kase, caseDocs]);
  const caseFollowups = useMemo(
    () => followups.filter((f) => f.case_id === id).sort((a, b) => b.due_date.localeCompare(a.due_date)),
    [followups, id],
  );
  const currentConclusion: UwConclusion | null = caseAssessments[0]?.conclusion ?? null;
  /** 核保参考：从知识库按病名取第一条口径，展示分险种结论 / 关注点 / 要补资料 */
  const kbRef = useMemo(() => {
    if (!kase) return null;
    try {
      const hit = searchUwDiseases(kase.disease_name, 1)[0];
      if (!hit) return null;
      return { d: hit, p: diseaseProfile(hit) };
    } catch {
      return null;
    }
  }, [kase]);
  const similarCases = useMemo(() => {
    if (!kase) return [];
    const candidates: SimilarCaseInput[] = findSimilarAssessedCases(kase.id).map((r) => ({
      id: r.id,
      caseId: r.case_id,
      applicantName: r.applicant_name,
      diseaseName: r.disease_name,
      diseaseCategory: r.disease_category,
      applyProduct: r.apply_product,
      conclusion: r.conclusion as UwConclusion,
      summary: r.summary,
      createdAt: r.created_at,
    }));
    return rankSimilarCases(
      {
        diseaseName: kase.disease_name,
        diseaseCategory: kase.disease_category,
        applyProduct: kase.apply_product,
        conclusion: caseAssessments[0]?.conclusion ?? null,
      },
      candidates,
    );
  }, [kase, caseAssessments]);

  // 列表页「资料」按钮带 #docs 进来时，直接落在资料分区（hash 变化也生效）
  useEffect(() => {
    if (location.hash === '#docs') setTab('docs');
  }, [location.hash]);

  if (!kase) {
    return (
      <div className="px-4 pt-6 lg:px-0">
        <div className="m-card px-4 py-12 text-center text-[14px] text-ink-soft">案例不存在或已删除。</div>
      </div>
    );
  }
  const editable = can(role, 'edit');
  const assessable = can(role, 'assess');
  const latest = caseAssessments[0];

  const doAssess = async () => {
    setAssessing(true);
    try {
      const r = await runAssessment(kase, useAi, role, useAi ? modelId : undefined);
      if (r.aiError) toast.warning(r.aiError);
      else toast.success('评估完成');
      if (r.gap.insufficient) toast.warning('依据不足，本次只给「建议人工」，补齐资料后可重新评估');
      useAppStore.getState().reloadAll();
    } catch (e) {
      toast.error(`评估失败：${String(e).slice(0, 160)}`);
    } finally {
      setAssessing(false);
    }
  };

  const startAssess = () => {
    haptic();
    // 资料不全还硬出档位，比不给结论更危险 —— 先让代理人确认「我知道会降级」
    if (evidenceGap?.insufficient) {
      setConfirmAssess(true);
      return;
    }
    void doAssess();
  };

  const openReview = (status: 'ok' | 'revised') => {
    haptic();
    setReviewNote('');
    setReviewDialog({ open: true, status });
  };

  const submitReview = () => {
    if (!latest) return;
    if (reviewDialog.status === 'revised' && !reviewNote.trim()) {
      toast.warning('标记修正时请写一句原因，方便以后回溯');
      return;
    }
    reviewAssessment(latest.id, reviewDialog.status, reviewNote);
    setReviewDialog({ open: false, status: 'ok' });
    toast.success(reviewDialog.status === 'ok' ? '已记录复核确认' : '已记录修正说明');
  };

  const sharePoster = async () => {
    if (!latest) return;
    setPosterBusy(true);
    try {
      const layers = conclusionLayers(latest.conclusion, CONCLUSION_META[latest.conclusion].label);
      const blob = await renderConclusionPoster({
        name: maskNames ? maskName(kase.applicant_name) : kase.applicant_name,
        disease: kase.disease_name,
        product: kase.apply_product,
        amountText: fmtWan(kase.apply_amount),
        conclusion: latest.conclusion,
        plain: layers.plain,
        nextStep: layers.nextStep,
        summary: latest.summary,
      });
      const outcome = await shareOrSavePoster(blob, posterFileName(latest.conclusion, kase.disease_name));
      toast.success(
        outcome === 'wechat'
          ? '已打开微信，选择好友即可发送'
          : outcome === 'shared'
            ? '图卡已分享'
            : '图卡已保存，可直接发微信',
      );
    } catch (e) {
      toast.error(`图卡生成失败：${String(e).slice(0, 120)}`);
    } finally {
      setPosterBusy(false);
    }
  };

  const openDocDialog = (doc?: IUwCaseDoc) => {
    setDocErrors([]);
    if (doc) {
      setDocForm({ kind: doc.kind, hospital: doc.hospital, doc_date: doc.doc_date, diagnosis: doc.diagnosis, summary: doc.summary });
      setDocDialog({ open: true, editing: doc });
    } else {
      setDocForm({ kind: DOC_KINDS[0], hospital: '', doc_date: '', diagnosis: '', summary: '' });
      setDocDialog({ open: true });
    }
  };

  const submitDoc = () => {
    const errs: string[] = [];
    if (!docForm.kind) errs.push('资料类型');
    if (!docForm.summary.trim() && !docForm.diagnosis.trim()) errs.push('诊断或摘要至少填一项');
    setDocErrors(errs);
    if (errs.length > 0) return;
    if (!id) return;
    const editing = docDialog.editing;
    saveDoc({
      case_id: id, kind: docForm.kind, hospital: docForm.hospital.trim(),
      doc_date: docForm.doc_date, diagnosis: docForm.diagnosis.trim(), summary: docForm.summary.trim(),
    }, editing?.id);
    setDocDialog({ open: false });
    toast.success(editing ? '病史资料已更新' : '病史资料已添加');
  };

  const infoRows: [string, string][] = [
    ['医学分类', kase.disease_category || '未分类'],
    ['确诊时间', kase.diagnosed_at || '未填'],
    ['病程', kase.duration || '未填'],
    ['治疗状态', kase.treatment_status || '未填'],
    ['并发症', kase.complications || '无'],
    ['家族史', kase.family_history || '无'],
    ['年龄', kase.age != null ? `${kase.age} 岁` : '未填'],
    ['身高体重', kase.height_cm && kase.weight_kg ? `${kase.height_cm}cm / ${kase.weight_kg}kg` : '未填'],
    ['吸烟', kase.smoking || '未填'],
    ['饮酒', kase.drinking || '未填'],
    ['职业', kase.occupation || '未填'],
    ['补充说明', kase.notes || '无'],
  ];

  return (
    <div className="flex flex-1 flex-col">
      {/* 吸顶标题栏 + 右侧操作（编辑 / 归档） */}
      <AppBar
        title="案例详情"
        subtitle={`${kase.status === 'done' ? '已评估' : kase.status === 'archived' ? '已归档' : '待评估'} · 编号 ${kase.id.slice(0, 8).toUpperCase()}`}
      />

            <div className="flex flex-1 flex-col gap-3 px-4 pb-2 pt-2 lg:px-0">
        <SegmentedTabs
          ariaLabel="案例详情分区"
          value={tab}
          onChange={(v) => { haptic(); setTab(v as DetailTab); }}
          items={[
            { value: 'overview', label: '概览' },
            { value: 'docs', label: '资料', count: caseDocs.length },
            { value: 'assess', label: '评估', count: caseAssessments.length },
          ]}
        />

<AnimatePresence mode="wait" initial={false}>
        {tab === 'overview' && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="flex flex-col gap-3"
          >
        {/* 头卡：结论着色头像 + 姓名 + 徽章 + 疾病 / 险种 / 保额 + 小胶囊 */}
        <div className="m-card flex items-start gap-3.5 p-4">
          <span
            className={cn(latest ? conclusionAvatarClass(latest.conclusion) : 'avatar-tone t-violet', '!size-[52px] !rounded-[18px] !text-[20px]')}
          >
            {(maskNames ? maskName(kase.applicant_name) : kase.applicant_name).slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="truncate text-[18px] font-extrabold leading-tight tracking-tight text-ink">
                {maskNames ? maskName(kase.applicant_name) : kase.applicant_name}
              </h1>
              {latest ? <ConclusionBadge conclusion={latest.conclusion} /> : <span className="tag-pill t-amber">待评估</span>}
            </div>
            <p className="mt-1 truncate text-[12.5px] text-ink-soft">
              {kase.disease_name} · {kase.apply_product || '未选险种'} · {fmtWan(kase.apply_amount)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="tag-pill t-violet">{kase.severity || '未分级'}</span>
              <span className="tag-pill t-gray">{latest ? '已评估' : '待评估'}</span>
              <span className="tag-pill t-gray">录入 {fmtDate(kase.created_at)}</span>
            </div>
          </div>
          {editable && (
            <div className="flex shrink-0 flex-col gap-1.5">
              <button
                type="button"
                aria-label="编辑"
                className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary transition-transform active:scale-90"
                onClick={() => { haptic(); navigate(`/cases/${kase.id}/edit`); }}
              >
                <Pencil className="size-4" />
              </button>
              <button
                type="button"
                aria-label="归档"
                className="flex size-9 items-center justify-center rounded-full bg-muted text-ink-soft transition-transform active:scale-90 disabled:opacity-40"
                disabled={kase.status === 'archived'}
                onClick={() => { haptic(); setConfirmArchive(true); }}
              >
                <Archive className="size-4" />
              </button>
            </div>
          )}
        </div>

        {/* 最新结论：参考档位 → 客户听得懂的说法 → 下一步动作 */}
        {latest && (() => {
          const layers = conclusionLayers(latest.conclusion, CONCLUSION_META[latest.conclusion].label);
          const gapTag = latest.missing_critical > 0;
          return (
            <section className="m-card p-5">
              <div className="mb-2 flex items-center justify-between">
 <h2 className="t-h3 text-ink">最新评估</h2>
                <span className="text-[0.8125rem] text-ink-faint">{fmtDateTime(latest.created_at)}</span>
              </div>

              <div className="flex items-center gap-2.5">
                <ConclusionDial
                  level={CONCLUSION_META[latest.conclusion].level}
                  className={cn('size-9 shrink-0', conclusionToneText(latest.conclusion))}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className={cn('text-[0.9375rem] font-semibold leading-tight', conclusionToneText(latest.conclusion))}>
                      {layers.label}
                    </span>
                    <span className="text-[0.8125rem] text-ink-faint">置信度 {latest.confidence}</span>
                    {gapTag && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-warning/12 px-1.5 py-0.5 text-[0.75rem] font-semibold text-warning">
                        <AlertTriangle className="size-2.5" /> 依据不足
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[0.8125rem] text-ink-faint">
                    {latest.ai_used ? `AI：${latest.model_name}` : '本地规则'} · 命中 {latest.local_hits} 条依据
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto h-8 shrink-0 px-2 text-[0.8125rem]"
                  disabled={posterBusy}
                  onClick={() => void sharePoster()}
                >
                  <ImageDown className="size-3.5" /> {posterBusy ? '生成中…' : '图卡'}
                </Button>
              </div>

              <p className="mt-2.5 text-[0.875rem] leading-relaxed text-ink-soft">{latest.summary}</p>

              {/* 三层：客户可听的说法 + 代理人下一步 */}
              <div className="mt-3 space-y-2 rounded-xl bg-panel-2/70 p-3">
                <div>
                  <p className="text-[0.75rem] font-semibold uppercase tracking-wide text-ink-faint">跟客户怎么说</p>
                  <p className="mt-0.5 text-[0.875rem] font-semibold leading-relaxed text-ink">{layers.plain}</p>
                </div>
                <div>
                  <p className="text-[0.75rem] font-semibold uppercase tracking-wide text-ink-faint">下一步做什么</p>
                  <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-ink-soft">{layers.nextStep}</p>
                </div>
              </div>

              {/* 人工复核留痕 */}
              {assessable && (
                <div className="mt-3 flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                  {latest.review_status ? (
                    <span className="inline-flex min-w-0 items-center gap-1 text-[0.8125rem] text-success">
                      <ShieldCheck className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {latest.review_status === 'revised' ? '已修正' : '已确认'} · {latest.reviewed_by || '核保员'} · {fmtDateTime(latest.reviewed_at)}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[0.8125rem] text-ink-faint">尚未人工复核</span>
                  )}
                  <div className="ml-auto flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      className="rounded-lg border border-success/30 bg-success/8 px-2 py-1 text-[0.8125rem] font-semibold text-success"
                      onClick={() => openReview('ok')}
                    >
                      确认结论
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-warning/35 bg-warning/8 px-2 py-1 text-[0.8125rem] font-semibold text-warning"
                      onClick={() => openReview('revised')}
                    >
                      标记修正
                    </button>
                  </div>
                </div>
              )}
              {latest.review_note && (
                <p className="mt-1.5 rounded-lg bg-warning/8 px-2 py-1.5 text-[0.8125rem] leading-relaxed text-ink-soft">
                  复核备注：{latest.review_note}
                </p>
              )}
            </section>
          );
        })()}

        {/* 核保参考：知识库按病名给出的分险种口径（关注点 / 结论 / 要补资料） */}
        {kbRef && (() => {
          const { d, p } = kbRef;
          return (
            <section className="m-card p-4">
              <div className="mb-2.5 flex items-center gap-2">
                <span className="tile-ico is-sm !rounded-[12px]">
                  <TabKnowledge size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[14px] font-bold text-ink">核保参考 · {d.name}</h2>
                  <p className="mt-0.5 truncate text-[11px] text-ink-faint">
                    {p.source === 'disease' ? '病种意见' : p.familyLabel} · {d.category || '未分类'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { haptic(); navigate(`/knowledge?q=${encodeURIComponent(d.name)}`); }}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary-soft px-2.5 py-1 text-[11.5px] font-semibold text-primary active:scale-[0.96]"
                >
                  完整口径 <IcChevronRight size={12} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.focus.map((f) => (
                  <span key={f} className="rounded-lg bg-primary-soft px-2 py-1 text-[11px] leading-none text-accent-foreground">{f}</span>
                ))}
              </div>
              <div className="mt-2.5 space-y-1.5">
                {p.verdicts.map((v) => (
                  <div key={v.product} className="flex items-start gap-2.5 rounded-[14px] bg-muted px-3 py-2">
                    <span className="w-11 shrink-0 pt-0.5 text-[11.5px] font-bold text-ink-soft">{v.product}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ConclusionBadge conclusion={v.tier} className="origin-left scale-90" />
                        {v.rate && <span className="rounded-full bg-card px-1.5 py-0.5 text-[10.5px] leading-none text-ink-soft">{v.rate}</span>}
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">{v.reason}</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-soft">
                <span className="font-semibold text-ink-faint">需要的资料：</span>{p.docs.join(' · ')}
              </p>
              <p className="mt-2 rounded-xl border border-dashed border-border px-3 py-2 text-[11px] leading-relaxed text-ink-faint">{p.note}</p>
            </section>
          );
        })()}

        {/* 依据不足提示：先告知后果，再让代理人决定要不要现在评估 */}
        {evidenceGap?.insufficient && (
          <section className="rounded-2xl border border-warning/40 bg-warning/8 p-3.5">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="min-w-0">
                <p className="text-[0.875rem] font-semibold text-ink">依据不足，结论会被降级为「建议人工」</p>
                <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-soft">
                  {evidenceGap.reason}。
                  {evidenceGap.criticalLabels.length > 0 && `建议先补：${evidenceGap.criticalLabels.slice(0, 3).join('、')}。`}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* 复查提醒（功能5） */}
        <FollowupCard
          conclusion={currentConclusion}
          followups={caseFollowups}
          onSave={(dueDate, note) => {
            if (!latest) { toast.warning('请先发起一次评估，再设置复查提醒'); return; }
            saveFollowup(kase.id, latest.id, latest.conclusion, dueDate, note);
            toast.success('复查提醒已设置');
          }}
          onToggle={toggleFollowupDone}
          onDelete={deleteFollowup}
          onReassess={assessable ? startAssess : undefined}
        />
          </motion.div>
        )}
        {tab === 'docs' && (
          <motion.div
            key="docs"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="flex flex-col gap-3"
          >
        {/* 健康与告知信息：只展示已填写字段，未填的不占格子 */}
        <section className="m-card p-4">
          <h2 className="t-h3 mb-3 text-ink">健康与告知信息</h2>
          <div className="grid grid-cols-2 gap-2">
            {infoRows.filter(([, v]) => v && v !== '未填' && v !== '无').map(([k, v]) => (
              <div key={k} className="min-w-0 rounded-xl bg-panel-2 px-3 py-2.5">
                <span className="block text-[0.6875rem] leading-none text-ink-faint">{k}</span>
                <span className="mt-1.5 block truncate text-[0.8125rem] font-medium text-ink" title={v}>{v}</span>
              </div>
            ))}
          </div>
        </section>
          {infoRows.every(([, v]) => !v || v === '未填' || v === '无') && (
            <p className="text-[0.8125rem] text-ink-faint">还没有填写疾病与健康信息，点右上角编辑补充。</p>
          )}

        {/* 健康告知补全清单（可勾选 / 可复制 / 可分享） */}
        <DisclosureChecklist
          items={disclosureItems}
          applicantName={kase.applicant_name}
          diseaseName={kase.disease_name}
          maskNames={maskNames}
        />

        {/* 病史资料：三列分类 + 明细列表 */}
        <section id="docs" className="m-card p-5">
          <div className="mb-3 flex items-center justify-between">
 <h2 className="t-h3 text-ink">资料文件（{caseDocs.length}）</h2>
            {editable && (
              <button
                type="button"
                onClick={() => openDocDialog()}
                className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1.5 text-[0.8125rem] font-semibold leading-none text-primary"
              >
                <Plus className="size-3.5" /> 添加
              </button>
            )}
          </div>
          {caseDocs.length === 0 ? (
            <EmptyHint dense>还没有病史资料。补录门诊 / 检查报告要点，评估结论会更准。</EmptyHint>
          ) : (
            <>
              <div className="mb-3 grid grid-cols-3 gap-2">
                {(() => {
                  const groups = new Map<string, number>();
                  for (const d of caseDocs) groups.set(d.kind, (groups.get(d.kind) ?? 0) + 1);
                  return [...groups.entries()].slice(0, 3).map(([kind, n], i) => (
                    <motion.div
                      key={kind}
                      layout
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, ease: EASE_OUT, delay: i * 0.05 }}
                      className="rounded-xl bg-panel-2 px-2 py-2.5 text-center"
                    >
                      <IcoFolder size={30} className="mx-auto" />
                      <div className="mt-1.5 truncate text-[0.75rem] text-ink-soft">{kind}</div>
                      <div className="mt-0.5 text-[0.6875rem] text-ink-faint">{n} 份</div>
                    </motion.div>
                  ));
                })()}
              </div>
              <motion.div layout className="space-y-2">
                <AnimatePresence initial={false}>
                  {caseDocs.map((d) => (
                    <motion.div
                      key={d.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -18, scale: 0.98 }}
                      transition={{ duration: 0.24, ease: EASE_OUT }}
                      className="flex items-center gap-3 overflow-hidden rounded-[0.75rem] border border-border bg-card p-3"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-[0.5rem] bg-primary-soft px-1 text-center text-[0.75rem] font-medium leading-tight text-primary">
                        {d.kind}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.875rem] font-medium text-ink">{d.hospital || '医院未填'}</p>
                        <p className="mt-1 truncate text-[0.75rem] text-ink-faint">{d.doc_date || '日期未填'}</p>
                        <p className="mt-1 line-clamp-2 text-[0.8125rem] leading-relaxed text-ink-soft">{d.diagnosis || d.summary}</p>
                      </div>
                      {editable && (
                        <button
                          type="button"
                          aria-label="删除资料"
                          className="flex size-11 shrink-0 items-center justify-center rounded-[0.75rem] text-ink-faint hover:text-destructive"
                          onClick={() => setPendingDocDelete(d)}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>
            </>
          )}
        </section>
          </motion.div>
        )}
        {tab === 'assess' && (
          <motion.div
            key="assess"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="flex flex-col gap-3"
          >
        {/* 复查 / 重评后的结论变化：一眼看出这次是变好还是变差 */}
        {caseAssessments.length >= 2 && (() => {
          const prev = caseAssessments[1];
          const curr = caseAssessments[0];
          const up = CONCLUSION_META[curr.conclusion].level < CONCLUSION_META[prev.conclusion].level;
          const same = curr.conclusion === prev.conclusion;
          return (
            <section className="m-card p-5">
              <div className="mb-2.5 flex items-center justify-between">
 <h2 className="t-h3 text-ink">结论变化</h2>
                <span className="text-[0.8125rem] text-ink-faint">{fmtDateTime(prev.created_at)} → 最新</span>
              </div>
              <div className="flex items-center justify-center gap-3 rounded-xl bg-panel-2/70 px-3 py-3">
                <div className="flex flex-col items-center gap-1">
                  <ConclusionBadge conclusion={prev.conclusion} />
                  <span className="text-[0.75rem] text-ink-faint">上次</span>
                </div>
                <ArrowRight className={cn('size-4', same ? 'text-ink-faint' : up ? 'text-success' : 'text-warning')} />
                <div className="flex flex-col items-center gap-1">
                  <ConclusionBadge conclusion={curr.conclusion} />
                  <span className="text-[0.75rem] text-ink-faint">本次</span>
                </div>
              </div>
              <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink-soft">
                {same
                  ? '档位未变：补充资料后重评仍维持同一结论，可信度提高。'
                  : up
                    ? '档位向好：补齐资料后结论更乐观，可据此推进投保。'
                    : '档位变差：新资料带来更谨慎的结论，建议先与客户对齐预期。'}
              </p>
            </section>
          );
        })()}

        {/* 结论洞察：依据溯源 / 客户话术 / 多险种对比（功能1/2/6） */}
        {latest && (
          <InsightCard
            kase={kase}
            conclusion={latest.conclusion}
            evidence={((): UwEvidence[] => { try { return JSON.parse(latest.evidence) as UwEvidence[]; } catch { return []; } })()}
          />
        )}

        {/* 评估历史 */}
        <section className="m-card p-5">
 <h2 className="t-h3 mb-3 text-ink">评估记录（{caseAssessments.length}）</h2>
          {caseAssessments.length === 0 ? (
            <p className="py-3 text-center text-[0.8125rem] text-ink-faint">尚未发起过评估。</p>
          ) : (
            <div className="space-y-2">
              {caseAssessments.map((a) => {
                const reasons: string[] = (() => { try { return JSON.parse(a.reasons) as string[]; } catch { return []; } })();
                const evidence: UwEvidence[] = (() => { try { return JSON.parse(a.evidence) as UwEvidence[]; } catch { return []; } })();
                const evidenceRows = evidence.length > 0 ? uwDiseasesByIds(evidence.map((e) => e.id)) : [];
                const open = expanded === a.id;
                return (
                  <div key={a.id} className="overflow-hidden rounded-xl border border-border/70">
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
                      onClick={() => setExpanded(open ? null : a.id)}
                    >
                      <ConclusionBadge conclusion={a.conclusion} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.8125rem] text-ink">{a.summary}</span>
                        <span className="mt-0.5 block truncate text-[0.75rem] text-ink-faint">
                          {fmtDateTime(a.created_at)} · 置信度{a.confidence}
                          {evidence.length > 0 && ` · 依据 ${evidence.length} 条`}
                        </span>
                      </span>
                      <ChevronDown className={cn('size-4 shrink-0 text-ink-faint transition-transform', open && 'rotate-180')} />
                    </button>
                    {open && (
                      <div className="space-y-3 border-t border-border/70 px-3 py-3">
                        {reasons.length > 0 && (
                          <ul className="space-y-1 text-[0.8125rem] leading-relaxed">
                            {reasons.map((r, i) => (
                              <li key={i} className="flex gap-2">
                                <span className="shrink-0 text-ink-faint">{i + 1}.</span>
                                <span className="min-w-0 text-ink-soft">{r}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {evidenceRows.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[0.75rem] text-ink-faint">知识库依据：</p>
                            {evidenceRows.map((e) => (
                              <details key={e.id} className="rounded-lg bg-panel-2 px-3 py-1.5 text-[0.8125rem]">
                                <summary className="cursor-pointer font-medium text-ink">{e.name}（{e.category}）</summary>
                                <p className="mt-1 whitespace-pre-wrap text-ink-soft">{e.summary}</p>
                                <p className="mt-1 whitespace-pre-wrap text-ink">{e.advice}</p>
                              </details>
                            ))}
                          </div>
                        )}
                        {a.local_hits === 0 && (
                          <p className="text-[0.75rem] leading-relaxed text-ink-faint">本地知识库零命中，结论来自大模型或人工判断，参考价值有限。</p>
                        )}
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="outline" className="h-9" onClick={() => void copyWithToast(
                            buildShareText(a.summary, [['结论', a.summary], ['置信度', a.confidence], ['理由', reasons.join('；') || '—']], '评估结论仅供参考，正式结论以保险公司为准。'), '评估结论已复制')}>
                            <Copy className="size-3.5" /> 复制
                          </Button>
                          <Button size="sm" className="h-9" onClick={() => void shareWithToast(
                            buildShareText(a.summary, [['结论', a.summary], ['置信度', a.confidence], ['理由', reasons.join('；') || '—']], '评估结论仅供参考，正式结论以保险公司为准。'), '核保评估结论')}>
                            <IcWechat size={15} /> 分享微信
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 评估设置（主按钮固定在底部通栏，不在这里重复） */}
        {assessable && (
          <section className="m-card p-4">
            <h2 className="t-h3 mb-2 text-ink">评估设置</h2>
            <label className="flex items-center gap-2 text-[0.8125rem] text-ink-soft">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={useAi}
                disabled={!aiReady || assessing}
                onChange={(e) => setUseAi(e.target.checked)}
              />
              大模型深度分析{!aiReady && '（未配置模型）'}
            </label>
            {useAi && aiModels.length > 0 && (
              <div className="mt-2.5 flex items-center gap-2">
                <span className="shrink-0 text-[0.75rem] text-ink-faint">使用模型</span>
                <AnimatedSelect
                  size="sm"
                  ariaLabel="评估使用的模型"
                  className="min-w-0 flex-1"
                  value={modelId}
                  onChange={(v) => { setPickedModelId(v); writePref('assess.modelId.v1', v); }}
                  options={aiModels.map((m) => ({ value: m.id, label: m.label }))}
                />
              </div>
            )}
            <p className="mt-2 text-[0.75rem] leading-relaxed text-ink-faint">
              本地知识库检索即时出结论；未配置大模型也可只用本地规则评估。结论都会过「依据守卫」。
            </p>
          </section>
        )}

        {/* 相似历史案例（功能4） */}
        <SimilarCasesCard rows={similarCases} />
          </motion.div>
        )}
</AnimatePresence>

        <p className="px-2 pb-2 text-center text-[0.75rem] leading-relaxed text-ink-faint">
          评估结论仅供展业沟通参考，正式核保结论以保险公司出具文件为准。
        </p>
      </div>

      {/* 病史资料表单弹窗 */}
      <FormDialog
        open={docDialog.open}
        title={docDialog.editing ? '编辑病史资料' : '添加病史资料'}
        submitText={docDialog.editing ? '保存' : '添加'}
        onSubmit={(e) => { e.preventDefault(); submitDoc(); }}
        onOpenChange={(o) => setDocDialog((s) => ({ ...s, open: o }))}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>资料类型 *</Label>
              <AnimatedSelect
                ariaLabel="资料类型"
                value={docForm.kind}
                onChange={(v) => setDocForm((f) => ({ ...f, kind: v }))}
                options={DOC_KINDS.map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="space-y-1">
              <Label>医院</Label>
              <Input className="h-12" value={docForm.hospital} onChange={(e) => setDocForm((f) => ({ ...f, hospital: e.target.value }))} placeholder="如：市一院" />
            </div>
            <div className="space-y-1">
              <Label>日期</Label>
              <Input className="h-12" type="date" value={docForm.doc_date} onChange={(e) => setDocForm((f) => ({ ...f, doc_date: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>诊断</Label>
              <Input className="h-12" value={docForm.diagnosis} onChange={(e) => setDocForm((f) => ({ ...f, diagnosis: e.target.value }))} placeholder="如：结节性甲状腺肿" />
            </div>
          </div>
          <div className="space-y-1">
            <Label>报告要点 / 异常指标 *</Label>
            <Textarea className="min-h-20" value={docForm.summary} onChange={(e) => setDocForm((f) => ({ ...f, summary: e.target.value }))} placeholder="如：超声 TI-RADS 3 级，边界清，无钙化；甲功正常" />
          </div>
          {docErrors.length > 0 && (
            <p className="text-[0.8125rem] text-destructive">请补全：{docErrors.join('、')}</p>
          )}
        </div>
      </FormDialog>

      <ConfirmDialog
        open={confirmArchive}
        title="归档该案例？"
        description={kase.status === 'draft' ? '该案例尚未评估，归档后仍可随时恢复。' : '归档后列表默认不显示，可随时恢复。'}
        confirmText="归档"
        onOpenChange={setConfirmArchive}
        onConfirm={() => { setCaseStatus(kase.id, 'archived'); setConfirmArchive(false); toast.success('已归档'); }}
      />

      <ConfirmDialog
        open={pendingDocDelete !== null}
        title="删除病史资料？"
        description={`「${pendingDocDelete?.kind ?? ''}」删除后可在设置 → 数据体检中找回软删行。`}
        confirmText="删除"
        destructive
        onOpenChange={(o) => { if (!o) setPendingDocDelete(null); }}
        onConfirm={() => { if (pendingDocDelete) deleteDoc(pendingDocDelete.id); setPendingDocDelete(null); toast.success('已删除'); }}
      />

      <ConfirmDialog
        open={confirmAssess}
        title="资料不足，仍要现在评估？"
        description={`${evidenceGap?.reason ?? '关键告知项未补全'}。现在评估的结论会被降级为「建议人工」、置信度记为「低」；补齐资料后可随时重新评估。`}
        confirmText="仍然评估"
        onOpenChange={setConfirmAssess}
        onConfirm={() => { setConfirmAssess(false); void doAssess(); }}
      />

      <FormDialog
        open={reviewDialog.open}
        title={reviewDialog.status === 'ok' ? '确认这条结论？' : '标记结论需修正'}
        submitText="保存留痕"
        onSubmit={(e) => { e.preventDefault(); submitReview(); }}
        onOpenChange={(o) => setReviewDialog((s) => ({ ...s, open: o }))}
      >
        <div className="space-y-2">
          <Label>
            复核说明{reviewDialog.status === 'revised' && <span className="text-destructive"> *</span>}
          </Label>
          <Textarea
            className="min-h-20"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder={reviewDialog.status === 'ok'
              ? '如：已核对门诊病历原件，结论与资料一致'
              : '如：超声实为 TI-RADS 4a，结论应由加费改为除外'}
          />
          <p className="text-[0.8125rem] leading-relaxed text-ink-faint">
            留痕只记录人工复核结果，不改动原始评估内容；记录会写入操作日志，便于合规追溯。
          </p>
        </div>
      </FormDialog>

      {/* 悬浮「问小保 · 疾病名」胶囊（sticky 吸附在底栏上方） */}
      <div className={cn('ask-fab', assessable ? 'ask-fab--raised' : 'ask-fab--dock')}>
        <button
          type="button"
          className="ask-fab-pill"
          aria-label={`问小保 · ${kase.disease_name}`}
          onClick={() => {
            haptic();
            navigate(`/ai-chat?q=${encodeURIComponent(`${kase.disease_name} 投保时核保怎么判？`)}`);
          }}
        >
          <span className="flex size-[30px] items-center justify-center overflow-hidden rounded-full bg-primary-soft">
            <Mascot size={30} small still />
          </span>
          <span className="ask-fab-label">问小保 · {kase.disease_name}</span>
        </button>
      </div>

      {/* 底部 sticky 主按钮：页面主操作永远在拇指可达处 */}
      {assessable && (
        <div className="bottom-cta page-pad lg:px-0">
          <button type="button" className="bottom-cta-btn cta-grad" disabled={assessing} onClick={startAssess} aria-busy={assessing}>
            {assessing ? (
              <motion.span
                className="flex"
                animate={{ rotate: 360 }}
                transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
              >
                <RefreshCw className="size-4" />
              </motion.span>
            ) : latest ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />}
            {assessing ? '评估中…' : latest ? '重新评估（对比上次）' : '发起核保评估'}
            <IcArrowRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
