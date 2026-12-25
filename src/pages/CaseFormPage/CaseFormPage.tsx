// 案例录入 / 编辑（保鉴 2.0）：顶栏 → 三步步骤条 → 表单卡
// → 底部 sticky 主按钮（上一步 / 下一步 / 保存并去评估）。三步：基本信息 → 疾病与病史 → 投保计划。
// 投保计划：险种单选胶囊 + 保额快捷选项胶囊。必填项齐全才能提交。
// EXPORTS: default CaseFormPage
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Save } from 'lucide-react';
import { useAppStore, EMPTY_CASE_FORM, type CaseForm } from '@/stores/app-store';
import { can } from '@/lib/auth';
import { logAction, searchUwDiseases } from '@/db/repositories';
import { AppBar } from '@/components/app';
import { AnimatedModal, AnimatedSelect, StepFlow, StepIndicator, StepSuccess, SuggestDropdown } from '@/components/motion';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import type { IUwDisease } from '@/data/types';
import { fmtWan, parseWanToCents, WAN_QUICK_OPTIONS } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const SEVERITIES = ['未分级', '轻度', '中度', '重度'];
const TREATMENTS = ['', '治疗中', '已痊愈', '手术史', '服药中', '未治疗'];
const PRODUCTS = ['', '重疾险', '医疗险', '寿险', '意外险', '年金险', '其他险种'];
const SMOKE_DRINK = ['', '无', '已戒', '偶尔', '经常'];

/** 表单合法性：四个必填 + 保额 > 0 */
function validate(f: CaseForm): string[] {
  const errs: string[] = [];
  if (!f.applicant_name.trim()) errs.push('投保人姓名');
  if (!f.disease_name.trim()) errs.push('主诊断疾病');
  if (!f.apply_product) errs.push('投保险种');
  if (f.apply_amount <= 0) errs.push('申请保额');
  return errs;
}

const CARD = 'm-card p-5';
const FIELD = 'h-12 rounded-[14px]';

export default function CaseFormPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const role = useAppStore((s) => s.role);
  const cases = useAppStore((s) => s.data.cases);
  const saveCase = useAppStore((s) => s.saveCase);
  const ready = useAppStore((s) => s.ready);

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<CaseForm>(EMPTY_CASE_FORM);
  const [kw, setKw] = useState('');
  const [pickedName, setPickedName] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const loadedId = useRef<string | null>(null);

  // 编辑模式：从库回填表单
  useEffect(() => {
    if (!id || !ready || loadedId.current === id) return;
    const c = cases.find((x) => x.id === id);
    if (!c) { toast.error('案例不存在或已删除'); navigate('/cases'); return; }
    loadedId.current = id;
    queueMicrotask(() => setForm({
      applicant_name: c.applicant_name, gender: c.gender as CaseForm['gender'], age: c.age,
      height_cm: c.height_cm, weight_kg: c.weight_kg,
      smoking: c.smoking as CaseForm['smoking'], drinking: c.drinking as CaseForm['drinking'],
      occupation: c.occupation, disease_name: c.disease_name, disease_category: c.disease_category,
      severity: c.severity, diagnosed_at: c.diagnosed_at, duration: c.duration,
      treatment_status: c.treatment_status, complications: c.complications,
      family_history: c.family_history, apply_product: c.apply_product,
      apply_amount: c.apply_amount, notes: c.notes,
    }));
  }, [id, ready, cases, navigate]);

  // 从「问小保」报告分析卡转案例草稿：按链接参数预填主诊断、险种与备注（仅新建时生效一次）
  const prefillDone = useRef(false);
  const qDisease = (searchParams.get('disease') ?? '').trim();
  const qNotes = (searchParams.get('notes') ?? '').trim();
  const qProductRaw = (searchParams.get('product') ?? '').trim();
  useEffect(() => {
    if (id || !ready || prefillDone.current) return;
    if (!qDisease && !qNotes) return;
    prefillDone.current = true;
    const category = qDisease ? (searchUwDiseases(qDisease, 1)[0]?.category ?? '') : '';
    const product = PRODUCTS.includes(qProductRaw) ? qProductRaw : '';
    queueMicrotask(() => setForm((f) => ({
      ...f,
      disease_name: qDisease || f.disease_name,
      disease_category: category || f.disease_category,
      notes: qNotes || f.notes,
      apply_product: product || f.apply_product,
    })));
    if (qDisease) {
      setKw(qDisease);
      setPickedName(qDisease);
    }
  }, [id, ready, qDisease, qNotes, qProductRaw]);

  // 疾病名联想：敲 ≥2 个字符时检索知识库
  const hits = useMemo<IUwDisease[]>(
    () => (kw.trim().length < 2 || kw === pickedName ? [] : searchUwDiseases(kw.trim(), 6)),
    [kw, pickedName],
  );

  const errors = useMemo(() => validate(form), [form]);
  const editable = can(role, 'edit');

  if (!editable) {
    return (
      <div className="page-fill page-pad">
        <AppBar title={id ? '编辑核保案例' : '新建核保案例'} onBack={() => navigate(id ? `/cases/${id}` : '/cases')} />
        <div className="m-card mt-4 px-4 py-12 text-center text-[14px] text-ink-soft">当前角色为只读，不能录入案例。</div>
      </div>
    );
  }

  const set = <K extends keyof CaseForm>(key: K, value: CaseForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const pickDisease = (d: IUwDisease) => {
    set('disease_name', d.name);
    set('disease_category', d.category);
    setKw(d.name);
    setPickedName(d.name);
  };

  const submit = () => {
    if (errors.length > 0) {
      toast.error(`请补全：${errors.join('、')}`);
      setStep(errors.length > 2 ? 0 : 2);
      return;
    }
    const row = saveCase(form, id);
    if (!id) logAction('核保案例', `录入「${row.applicant_name}」${row.disease_name}`);
    toast.success(id ? '案例已更新' : '案例已创建，可发起评估');
    haptic(20);
    setSavedName(row.applicant_name);
    window.setTimeout(() => navigate(`/cases/${row.id}`), 720);
  };

  const steps = ['基本信息', '疾病情况', '投保计划'];
  const products = PRODUCTS.filter(Boolean);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <AppBar
        title={id ? '编辑核保案例' : '新建核保案例'}
        onBack={() => { haptic(); navigate(id ? `/cases/${id}` : '/cases'); }}
      />

      <div className="page-pad flex flex-col gap-3 pt-2 lg:px-0">
        <p className="px-1 text-[12px] text-ink-faint">
          {id ? '修改后重新评估，历史结论会保留' : '三步录入，保存后即可发起核保评估'}
        </p>

        {/* 三步步骤条 */}
        <div className="m-card !rounded-[20px] px-4 py-3">
          <StepIndicator
            steps={steps}
            current={step}
            onSelect={(i) => { haptic(); setStep(i); }}
          />
          <div className="mt-2 flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
            {steps.map((s, i) => (
              <span
                key={s}
                aria-hidden
                className={cn(
                  'h-1 flex-1 rounded-full transition-colors',
                  i === step ? 'bg-[image:var(--primary-grad)]' : i < step ? 'bg-success' : 'bg-border',
                )}
              />
            ))}
          </div>
        </div>

        <StepFlow step={step}>
          {step === 0 && (
            <section className={CARD}>
              <div className="grid grid-cols-2 gap-x-3 gap-y-5">
                <div className="col-span-2 space-y-1.5">
                  <Label>投保人姓名 *</Label>
                  <Input className={FIELD} value={form.applicant_name} onChange={(e) => set('applicant_name', e.target.value)} placeholder="如：张女士" />
                </div>
                <div className="space-y-1.5">
                  <Label>性别</Label>
                  <AnimatedSelect
                    ariaLabel="性别"
                    placeholder="未填"
                    value={form.gender}
                    onChange={(v) => set('gender', v as CaseForm['gender'])}
                    options={[{ value: 'male', label: '男' }, { value: 'female', label: '女' }]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>年龄（周岁）</Label>
                  <Input className={FIELD} type="number" value={form.age ?? ''} onChange={(e) => set('age', e.target.value === '' ? null : Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>职业</Label>
                  <Input className={FIELD} value={form.occupation} onChange={(e) => set('occupation', e.target.value)} placeholder="如：办公室文员" />
                </div>
                <div className="space-y-1.5">
                  <Label>身高（cm）</Label>
                  <Input className={FIELD} type="number" value={form.height_cm ?? ''} onChange={(e) => set('height_cm', e.target.value === '' ? null : Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>体重（kg）</Label>
                  <Input className={FIELD} type="number" value={form.weight_kg ?? ''} onChange={(e) => set('weight_kg', e.target.value === '' ? null : Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>吸烟</Label>
                  <AnimatedSelect
                    ariaLabel="吸烟"
                    placeholder="未填"
                    value={form.smoking}
                    onChange={(v) => set('smoking', v as CaseForm['smoking'])}
                    options={SMOKE_DRINK.filter(Boolean).map((v) => ({ value: v, label: v }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>饮酒</Label>
                  <AnimatedSelect
                    ariaLabel="饮酒"
                    placeholder="未填"
                    value={form.drinking}
                    onChange={(v) => set('drinking', v as CaseForm['drinking'])}
                    options={SMOKE_DRINK.filter(Boolean).map((v) => ({ value: v, label: v }))}
                  />
                </div>
              </div>
            </section>
          )}

          {step === 1 && (
            <section className={CARD}>
              <div className="relative space-y-1.5">
                <Label>主诊断疾病 *</Label>
                <Input
                  className={FIELD}
                  value={form.disease_name}
                  onChange={(e) => { set('disease_name', e.target.value); setKw(e.target.value); setPickedName(''); }}
                  placeholder="如：甲状腺结节（输 2 字起联想知识库）"
                />
                {hits.length > 0 && kw !== pickedName && (
                  <SuggestDropdown
                    items={hits.map((d) => ({ id: d.id, label: d.name, meta: d.category }))}
                    query={kw}
                    onPick={(it) => {
                      const d = hits.find((h) => h.id === it.id);
                      if (d) pickDisease(d);
                    }}
                  />
                )}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5">
                <div className="space-y-1.5">
                  <Label>医学分类</Label>
                  <Input className={FIELD} value={form.disease_category} onChange={(e) => set('disease_category', e.target.value)} placeholder="联想时自动带出" />
                </div>
                <div className="space-y-1.5">
                  <Label>严重程度</Label>
                  <AnimatedSelect
                    ariaLabel="严重程度"
                    value={form.severity}
                    onChange={(v) => set('severity', v)}
                    options={SEVERITIES.map((v) => ({ value: v, label: v }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>确诊时间</Label>
                  <Input className={FIELD} type="date" value={form.diagnosed_at} onChange={(e) => set('diagnosed_at', e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>病程</Label>
                  <Input className={FIELD} value={form.duration} onChange={(e) => set('duration', e.target.value)} placeholder="如：2 年 / 术后 5 年" />
                </div>
                <div className="space-y-1.5">
                  <Label>治疗状态</Label>
                  <AnimatedSelect
                    ariaLabel="治疗状态"
                    placeholder="未填"
                    value={form.treatment_status}
                    onChange={(v) => set('treatment_status', v)}
                    options={TREATMENTS.map((v) => ({ value: v, label: v || '未填' }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>家族史</Label>
                  <Input className={FIELD} value={form.family_history} onChange={(e) => set('family_history', e.target.value)} placeholder="如：父亲糖尿病" />
                </div>
              </div>
              <div className="mt-4 space-y-1.5">
                <Label>并发症 / 合并症（评估时会一并检索）</Label>
                <Textarea className="min-h-16" value={form.complications} onChange={(e) => set('complications', e.target.value)} placeholder="如：高血压、糖耐量异常" />
              </div>
            </section>
          )}

          {step === 2 && (
            <section className={CARD}>
              <div className="space-y-2">
                <Label>投保险种 *</Label>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="投保险种">
                  {products.map((v) => {
                    const active = form.apply_product === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => { haptic(); set('apply_product', v); }}
                        className={cn(
                          'h-10 rounded-full border text-[13px] font-semibold transition-all active:scale-[0.96]',
                          active
                            ? 'border-transparent bg-[image:var(--primary-grad)] text-primary-foreground shadow-[0_6px_14px_hsl(234_100%_68%/0.28)]'
                            : 'border-border bg-background text-ink-soft',
                        )}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 space-y-1.5">
                <Label>申请保额（万元）*</Label>
                <Input
                  className={FIELD}
                  inputMode="decimal"
                  value={form.apply_amount > 0 ? String(form.apply_amount / 100 / 10000) : ''}
                  onChange={(e) => set('apply_amount', parseWanToCents(e.target.value))}
                  placeholder="如：50（即 50 万元）"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {WAN_QUICK_OPTIONS.map((w) => {
                    const active = form.apply_amount === w * 10000 * 100;
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() => { haptic(); set('apply_amount', w * 10000 * 100); }}
                        className={cn(
                          'h-8 rounded-full border px-3.5 text-[12.5px] font-semibold leading-none transition-colors active:scale-[0.96]',
                          active
                            ? 'border-transparent bg-primary-soft text-primary'
                            : 'border-border bg-background text-ink-soft',
                        )}
                      >
                        {w} 万
                      </button>
                    );
                  })}
                </div>
                {form.apply_amount > 0 && (
                  <p className="mt-1 text-[11.5px] text-ink-faint">即 {fmtWan(form.apply_amount)}，保存后按此口径显示</p>
                )}
              </div>

              <div className="mt-5 space-y-1.5">
                <Label>补充说明（健康告知细节、体检异常等）</Label>
                <Textarea className="min-h-20" value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="如：超声提示 TI-RADS 3 级，边界清，无钙化" />
              </div>

              {errors.length > 0 && (
                <p className="mt-3 rounded-[14px] bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-destructive">
                  还缺：{errors.join('、')}
                </p>
              )}
            </section>
          )}
        </StepFlow>
      </div>

      {/* 底部 sticky 主按钮 */}
      <div className="bottom-cta page-pad lg:px-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => { haptic(); setStep((s) => s - 1); }}
            className="flex h-[52px] w-[112px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-border bg-card text-[13px] font-semibold text-ink shadow-[var(--shadow-card)] disabled:opacity-40"
          >
            <ArrowLeft className="size-4" /> 上一步
          </button>
          <button
            type="button"
            onClick={() => { haptic(); if (step < 2) setStep((s) => s + 1); else submit(); }}
            className="cta-grad flex h-[52px] flex-1 items-center justify-center gap-1.5 rounded-full text-[15px] font-bold"
          >
            {step < 2 ? <>下一步 <ArrowRight className="size-4" /></> : <>{id ? <Save className="size-4" /> : null} {id ? '保存修改' : '保存并去评估'}</>}
          </button>
        </div>
      </div>

      <AnimatedModal open={savedName !== null} onOpenChange={() => {}} size="sm" showClose={false}>
        <StepSuccess
          title={id ? '案例已更新' : '案例已创建'}
          desc={`${savedName ?? ''} · 即将进入案例详情`}
        />
      </AnimatedModal>
    </div>
  );
}