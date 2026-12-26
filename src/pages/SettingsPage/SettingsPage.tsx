// 设置（保鉴 2.0）：资料卡（小保头像 + 角色 + 案例/评估/资料计数）→ AI 模型多条卡片
// → 设置行（字号 / 姓名脱敏 / 进入密码 / 角色权限 / 备份恢复 / 清空数据 / 操作日志），
// 低频项折叠成行、点开展开完整操作，页面更短更聚焦。不显示更新记录。
// 仅管理员可进；核保员与只读在导航里看不到入口。
// EXPORTS: default SettingsPage
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BellRing, BookOpen, Check, ChevronDown, Copy, Cpu, DatabaseBackup, Eye, Globe, KeyRound, Loader2, Plus, RefreshCw, ScrollText, ShieldCheck, Sparkles, Trash2, Type as TypeIcon, Users, VolumeX,
} from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { useUpdateStore } from '@/stores/update-store';
import { can, changePin, hasPin, setupPin, verifyPin } from '@/lib/auth';
import { getAiConfig, saveAiConfig } from '@/services/aiConfig';
import {
  AI_PROVIDERS, entryLabel, fetchModelList, isEntryUsable, isLikelyVisionModel, modelSupportsVision,
  newModelEntry, testModelEntry, testVisionCapability, type AiConfig, type ModelEntry,
} from '@/domain/ai';
import { clearByCategories, pruneOldLogs, repos } from '@/db/repositories';
import { CLEAR_CATEGORIES, type ClearCategory } from '@/data/schema';
import { exportDbBytes, importDbBytes, persistNow } from '@/db/database';
import { dbFilePath } from '@/db/persist';
import { verifyDbBytes, summarizeVerify } from '@/db/dbVerify';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { AppBar, UserAvatar } from '@/components/app';
import { ConfirmDialog } from '@/components/shared';
import { AnimatedSelect, LogExplorer, ModelPicker } from '@/components/motion';
import { usePersistStatus } from '@/hooks/use-persist-status';
import { ROLE_META, type AppRole } from '@/data/types';
import { fmtDateTime } from '@/lib/format';
import { saveBytes } from '@/lib/export';
import { APP_VERSION } from '@/lib/brand';
import { usePref } from '@/lib/prefs';
import { clearScheduledFollowups, scheduleUpcomingFollowups } from '@/lib/notify';
import { haptic } from '@/lib/haptics';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { IcChevronRight, IcCpu, IcShield } from '@/components/icons';

type RowKey = 'textScale' | 'pin' | 'role' | 'backup' | 'clear' | 'logs';

/** 设置分组：标题在卡片外，卡片只承载内容 */
function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-1.5">
        <h2 className="text-[13px] font-bold tracking-wide text-ink-soft">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** 设置行：左侧圆角图标底 + 标题 + 右侧摘要 / 控件 / 箭头 */
function SettingRow({
  icon, label, summary, tone = 'default', onClick, right, expanded,
}: {
  icon: ReactNode;
  label: string;
  summary?: string;
  tone?: 'default' | 'destructive';
  onClick?: () => void;
  right?: ReactNode;
  expanded?: boolean;
}) {
  const inner = (
    <>
      <span className={cn('tile-ico is-sm', tone === 'destructive' && 't-rose')}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className={cn('block truncate text-[14px] font-semibold', tone === 'destructive' ? 'text-destructive' : 'text-ink')}>{label}</span>
        {summary ? <span className="mt-0.5 block truncate text-[11.5px] text-ink-faint">{summary}</span> : null}
      </span>
      {right ?? (onClick && (
        <ChevronDown className={cn('size-4 shrink-0 text-ink-faint transition-transform duration-200', expanded && 'rotate-180')} />
      ))}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-expanded={expanded} className="m-row">
      {inner}
    </button>
  ) : (
    <div className="m-row">{inner}</div>
  );
}

function RowBody({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-hidden"
        >
          <div className="px-4 pb-4 pt-1">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const checkUpdate = useUpdateStore((s) => s.check);
  const checkingUpdate = useUpdateStore((s) => s.phase === 'checking');
  const role = useAppStore((s) => s.role);
  const switchRole = useAppStore((s) => s.switchRole);
  const logs = useAppStore((s) => s.data.logs);
  const reloadAll = useAppStore((s) => s.reloadAll);
  const uiMaskNames = useAppStore((s) => s.uiMaskNames);
  const uiTextScale = useAppStore((s) => s.uiTextScale);
  const uiNickname = useAppStore((s) => s.uiNickname);
  const uiSignature = useAppStore((s) => s.uiSignature);
  const uiAvatar = useAppStore((s) => s.uiAvatar);
  const setMaskNames = useAppStore((s) => s.setMaskNames);
  const setTextScale = useAppStore((s) => s.setTextScale);
  const persist = usePersistStatus();
  const [cfg, setCfg] = useState<AiConfig>(() => getAiConfig());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [visionTestingId, setVisionTestingId] = useState<string | null>(null);
  const [fetchingModelsId, setFetchingModelsId] = useState<string | null>(null);
  const [fetchedModels, setFetchedModels] = useState<Record<string, string[]>>({});
  const [openRow, setOpenRow] = useState<RowKey | null>(null);
  const [dbPath, setDbPath] = useState('');
  const [pinOld, setPinOld] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [roleConfirm, setRoleConfirm] = useState<AppRole | null>(null);
  const [rolePin, setRolePin] = useState('');
  const [pinEnabled, setPinEnabled] = useState(() => hasPin());
  const [clearDialog, setClearDialog] = useState(false);
  const [clearCats, setClearCats] = useState<ClearCategory[]>(['cases']);
  const [notifyEnabled, setNotifyEnabled] = usePref<boolean>('notify.followups.enabled', true);
  const [quietEnabled, setQuietEnabled] = usePref<boolean>('notify.quiet.enabled', false);
  const [quietStart, setQuietStart] = usePref<string>('notify.quiet.start', '21:00');
  const [quietEnd, setQuietEnd] = usePref<string>('notify.quiet.end', '08:00');

  useEffect(() => {
    void dbFilePath().then(setDbPath);
  }, []);

  const toggleRow = (k: RowKey) => { haptic(); setOpenRow((cur) => (cur === k ? null : k)); };

  const providerOptions = useMemo(
    () => AI_PROVIDERS.map((p) => ({
      value: p.id,
      label: p.name,
      desc: p.id === 'custom'
        ? '手动填写接口地址与模型'
        : `${p.models.length} 个推荐模型 · ${p.baseUrl.replace(/^https?:\/\//, '').split('/')[0]}`,
    })),
    [],
  );

  const updateEntryById = (id: string, patch: Partial<ModelEntry>) => {
    setCfg((c) => ({ ...c, entries: c.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  };

  const addModel = () => {
    haptic();
    const e = newModelEntry();
    setCfg((c) => ({ ...c, entries: [...c.entries, e], activeId: c.activeId ?? e.id }));
    setEditingId(e.id);
  };

  const saveModel = (e: ModelEntry) => {
    if (!e.baseUrl.trim() || !e.model.trim()) { toast.error('接口地址与模型不能为空'); return; }
    const next: AiConfig = { ...cfg, activeId: cfg.activeId ?? e.id };
    saveAiConfig(next);
    setCfg(next);
    setEditingId(null);
    haptic(8);
    toast.success(`「${entryLabel(e)}」已保存`);
  };

  const testModel = async (e: ModelEntry) => {
    if (!isEntryUsable(e)) { toast.error('请先填全接口地址、模型与 API Key'); return; }
    haptic();
    setTestingId(e.id);
    const r = await testModelEntry(e);
    setTestingId(null);
    if (r.ok) toast.success(r.message);
    else toast.error(`连接失败：${r.message}`, { duration: 5000 });
  };

  /** 测试真实识图能力：发一张纯红小图，通过后顺手打开识图开关（保存后生效） */
  const testVision = async (e: ModelEntry) => {
    if (!isEntryUsable(e)) { toast.error('请先填全接口地址、模型与 API Key'); return; }
    haptic();
    setVisionTestingId(e.id);
    const r = await testVisionCapability(e);
    setVisionTestingId(null);
    if (r.ok) {
      updateEntryById(e.id, { vision: true });
      toast.success(`${r.message}（已打开识图开关，保存后生效）`);
    } else {
      toast.error(`识图测试未通过：${r.message}`, { duration: 5500 });
    }
  };

  /** 拉取服务商模型列表（部分服务商不支持，会提示手动填写） */
  const fetchModels = async (e: ModelEntry) => {
    if (!e.baseUrl.trim() || !e.apiKey.trim()) { toast.error('请先填写接口地址与 API Key'); return; }
    haptic();
    setFetchingModelsId(e.id);
    const r = await fetchModelList(e);
    setFetchingModelsId(null);
    if (r.ok && r.models.length) {
      setFetchedModels((prev) => ({ ...prev, [e.id]: r.models }));
      toast.success(r.message);
    } else {
      toast.error(r.message || '拉取失败，请手动填写模型名', { duration: 4500 });
    }
  };

  /** 复制一份模型配置，便于同服务商加备用模型 */
  const duplicateModel = (e: ModelEntry) => {
    haptic();
    const copy = newModelEntry({
      provider: e.provider,
      baseUrl: e.baseUrl,
      apiKey: e.apiKey,
      model: e.model,
      label: `${entryLabel(e)} 副本`.slice(0, 24),
      vision: e.vision,
    });
    setCfg((c) => {
      const idx = c.entries.findIndex((x) => x.id === e.id);
      const entries = [...c.entries];
      entries.splice(idx < 0 ? entries.length : idx + 1, 0, copy);
      return { ...c, entries };
    });
    setFetchedModels((prev) => (prev[e.id] ? { ...prev, [copy.id]: prev[e.id] } : prev));
    setEditingId(copy.id);
    toast.success('已复制配置，修改后点「保存此模型」');
  };
  const setActiveModel = (id: string) => {
    haptic();
    const next: AiConfig = { ...cfg, activeId: id };
    saveAiConfig(next);
    setCfg(next);
    toast.success('已设为默认模型');
  };

  const removeModel = (id: string) => {
    haptic();
    const entries = cfg.entries.filter((e) => e.id !== id);
    const activeId = cfg.activeId === id ? entries[0]?.id : cfg.activeId;
    const next: AiConfig = { entries, activeId };
    saveAiConfig(next);
    setCfg(next);
    setFetchedModels((prev) => {
      if (!prev[id]) return prev;
      const nextMap = { ...prev };
      delete nextMap[id];
      return nextMap;
    });
    if (editingId === id) setEditingId(null);
    toast.success('已删除该模型');
  };

  const submitChangePin = async () => {
    if (pinNew.length < 4 || pinNew.length > 6) { toast.error('新密码须为 4-6 位数字'); return; }
    try {
      if (pinEnabled) await changePin(pinOld, pinNew);
      else await setupPin(pinNew);
      await persistNow(true);
      setPinEnabled(true);
      toast.success(pinEnabled ? '密码已更新' : '密码已设置（仅用于角色切换验证）');
      setPinOld(''); setPinNew('');
    } catch (e) {
      toast.error(String(e instanceof Error ? e.message : e));
    }
  };

  const submitSwitchRole = async () => {
    if (!roleConfirm) return;
    if (pinEnabled && !(await verifyPin(rolePin))) { toast.error('密码不正确'); return; }
    switchRole(roleConfirm);
    toast.success(`已切换为「${ROLE_META[roleConfirm].label}」模式`);
    setRoleConfirm(null); setRolePin('');
    if (roleConfirm !== 'admin') navigate('/');
  };

  const exportBackup = async () => {
    await persistNow(true);
    const bytes = await exportDbBytes();
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uw-assistant-backup-${new Date().toISOString().slice(0, 10)}.db`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('备份已导出（建议存到云盘或 U 盘）');
  };

  const importBackup = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const verify = verifyDbBytes(bytes);
    if (!verify.ok) { toast.error(`备份校验未通过：${verify.problems[0] ?? '未知原因'}`); return; }
    try {
      await importDbBytes(bytes);
      toast.success(summarizeVerify(verify) + '，已恢复');
      reloadAll();
    } catch (e) {
      toast.error(`恢复失败：${String(e).slice(0, 120)}`);
    }
  };

  const doClear = () => {
    clearByCategories(clearCats, false);
    reloadAll();
    setClearDialog(false);
    toast.success('已清空所选类别（核保知识库已保留，可从备份恢复）');
  };

  const counts = useMemo(() => ({
    cases: useAppStore.getState().data.cases.length,
    assessments: useAppStore.getState().data.assessments.length,
    docs: useAppStore.getState().data.docs.length,
    knowledge: repos.uwDiseases.count(),
  }), [logs]);

  /** 诊断日志：只导技术快照与「操作类型 + 时间」，不含客户姓名 / 备注 */
  const exportDiag = async () => {
    const lines = [
      `保鉴 · 智能核保 诊断日志 v${APP_VERSION}`,
      `导出时间：${new Date().toISOString()}`,
      `平台：${typeof navigator !== 'undefined' ? navigator.userAgent : '未知'}`,
      `角色：${ROLE_META[role].label}`,
      `数据库：${dbPath || '未知'}`,
      `落盘状态：${persist.state}｜成功 ${persist.saveCount} 次｜失败 ${persist.failCount} 次`,
      `上次落盘：${persist.lastSavedAt ?? '—'}`,
      `落盘错误：${persist.lastError ?? '无'}`,
      `保护模式：${persist.protection ?? '未启用'}`,
      `记录数：案例 ${counts.cases}｜病史资料 ${counts.docs}｜评估 ${counts.assessments}｜知识库 ${counts.knowledge}`,
      `字号模式：${uiTextScale}｜姓名脱敏：${uiMaskNames ? '开' : '关'}`,
      '',
      '最近 50 条操作（仅类型与时间，不含客户信息）：',
      ...logs.slice(0, 50).map((l) => `${l.created_at}  ${l.action}`),
    ];
    const r = await saveBytes(
      new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
      `保鉴_诊断日志_${new Date().toISOString().slice(0, 10)}.txt`,
      'text/plain;charset=utf-8',
    );
    if (r.ok) toast.success('诊断日志已导出');
    else if (!r.cancelled) toast.error(`导出失败：${r.error ?? '未知错误'}`);
  };

  const adminOk = can(role, 'admin');
  if (!adminOk) {
    return (
      <div className="page-fill page-pad">
        <AppBar title="设置" subtitle="仅管理员可操作" />
        <div className="m-card mt-6 px-4 py-12 text-center text-[14px] text-ink-soft">
          设置仅管理员可操作。请管理员解锁后进入。
        </div>
      </div>
    );
  }

  return (
    <div className="page-fill">
      <AppBar title="设置" />

      <div className="page-pad flex flex-1 flex-col gap-5 pt-2 lg:px-0">
        {/* 资料卡：小保头像 + 角色 + 计数 */}
        <section className="m-card relative overflow-hidden px-4 pb-4 pt-4">
          <div className="dot-grid pointer-events-none absolute -right-4 -top-6 size-[120px] rounded-[36px] opacity-60" aria-hidden />
          <div className="relative flex items-center gap-3.5">
            <UserAvatar value={uiAvatar} size={64} label="我的头像" className="shadow-[var(--shadow-card)]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-[19px] font-extrabold tracking-tight text-ink">{uiNickname}</h1>
              </div>
              <p className="mt-0.5 truncate text-[11.5px] text-ink-faint">保鉴 · 智能核保</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="tag-pill t-violet">{ROLE_META[role].label}模式</span>
                <span className="tag-pill t-gray">v{APP_VERSION}</span>
              </div>
              {uiSignature ? (
                <p className="mt-1.5 truncate text-[11.5px] text-ink-soft">“{uiSignature}”</p>
              ) : null}
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-3 overflow-hidden rounded-[18px] bg-muted">
            {[
              { k: '案例', v: counts.cases },
              { k: '评估', v: counts.assessments },
              { k: '资料', v: counts.docs },
            ].map((c, i) => (
              <div key={c.k} className={cn('px-1 py-3 text-center', i > 0 && 'border-l border-border')}>
                <p className="actuarial-num truncate text-[18px] font-extrabold leading-none text-ink">{c.v}</p>
                <p className="mt-1.5 text-[11px] leading-none text-ink-faint">{c.k}</p>
              </div>
            ))}
          </div>
        </section>

        {/* AI 模型配置：多条模型卡片，点开逐条编辑 */}
        <Section title={(
          <span className="flex items-center gap-1.5">
            AI 模型配置
            {cfg.entries.length > 0 && <span className="tag-pill t-violet tabular-nums">{cfg.entries.length}</span>}
          </span>
        )}>
          <div className="m-card p-3">
            {cfg.entries.length === 0 ? (
              <div className="flex flex-col items-center px-2 pb-1 pt-2 text-center">
                <span className="tile-ico is-sm is-grad mb-2">
                  <IcCpu size={19} />
                </span>
                <p className="text-[13px] font-semibold text-ink">还没有配置模型</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
                  添加后，问小保与评估前都能切换使用
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {cfg.entries.map((e) => {
                  const active = cfg.activeId ? cfg.activeId === e.id : cfg.entries[0]?.id === e.id;
                  const editing = editingId === e.id;
                  const preset = AI_PROVIDERS.find((p) => p.id === e.provider);
                  const usable = isEntryUsable(e);
                  return (
                    <div
                      key={e.id}
                      className={cn(
                        'overflow-hidden rounded-[18px] border bg-background transition-colors',
                        editing ? 'border-primary/45' : 'border-border',
                      )}
                    >
                      <button
                        type="button"
                        aria-expanded={editing}
                        onClick={() => { haptic(); setEditingId(editing ? null : e.id); }}
                        className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-muted"
                      >
                        <span className={cn('tile-ico is-sm', active && 'is-grad')}>
                          <IcCpu size={19} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[14px] font-bold text-ink">{entryLabel(e)}</span>
                            {active && <span className="tag-pill t-violet">默认</span>}
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-ink-faint">
                            {preset?.name ?? '自定义'} · {usable ? '可调用' : '信息未填全'}{usable && modelSupportsVision(e) ? ' · 支持图片' : ''}
                          </span>
                        </span>
                        <ChevronDown className={cn('size-4 shrink-0 text-ink-faint transition-transform duration-200', editing && 'rotate-180')} />
                      </button>
                      <AnimatePresence initial={false}>
                        {editing && (
                          <motion.div
                            key="body"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="overflow-hidden"
                          >
                            <div className="space-y-3 border-t border-border px-3 pb-3 pt-3">
                              <div className="space-y-1">
                                <Label>显示名称（可选）</Label>
                                <Input
                                  className="h-11"
                                  value={e.label ?? ''}
                                  onChange={(ev) => updateEntryById(e.id, { label: ev.target.value })}
                                  placeholder="如 主力模型 / 备用模型"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label>服务商</Label>
                                <AnimatedSelect
                                  value={e.provider}
                                  onChange={(v) => {
                                    const p = AI_PROVIDERS.find((x) => x.id === v);
                                    const keepModel = !!e.model && !!p?.models.some((m) => m.id === e.model);
                                    const nextModel = p && p.models.length > 0 && !keepModel ? p.models[0].id : e.model;
                                    const nextOpt = p?.models.find((m) => m.id === nextModel);
                                    updateEntryById(e.id, {
                                      provider: v,
                                      baseUrl: p?.baseUrl ?? '',
                                      model: nextModel,
                                      vision: nextOpt?.vision,
                                    });
                                  }}
                                  options={providerOptions}
                                  placeholder="请选择服务商"
                                  searchable
                                  searchPlaceholder="搜索服务商"
                                  ariaLabel="服务商"
                                  className="w-full"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label>模型</Label>
                                <Input className="h-11" value={e.model} onChange={(ev) => updateEntryById(e.id, { model: ev.target.value })} placeholder="如 glm-4.6 / deepseek-chat" />
                              </div>
                              {preset && preset.models.length > 0 && (
                                <ModelPicker
                                  models={preset.models}
                                  value={e.model}
                                  onChange={(id) => {
                                    const opt = preset.models.find((m) => m.id === id);
                                    updateEntryById(e.id, { model: id, vision: opt?.vision });
                                  }}
                                />
                              )}
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={!e.baseUrl.trim() || !e.apiKey.trim() || fetchingModelsId === e.id}
                                  onClick={() => void fetchModels(e)}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-primary/35 bg-primary-soft/60 px-3 text-[11.5px] font-semibold text-primary active:scale-[0.97] disabled:opacity-40"
                                >
                                  {fetchingModelsId === e.id ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                                  {fetchingModelsId === e.id ? '拉取中…' : '拉取模型列表'}
                                </button>
                                {fetchedModels[e.id]?.length ? (
                                  <span className="text-[10.5px] text-ink-faint">接口返回 {fetchedModels[e.id].length} 个</span>
                                ) : (
                                  <span className="text-[10.5px] text-ink-faint">部分服务商不支持，可手动填写模型名</span>
                                )}
                              </div>
                              {fetchedModels[e.id]?.length ? (
                                <select
                                  aria-label="选择拉取的模型"
                                  value={fetchedModels[e.id].includes(e.model) ? e.model : ''}
                                  onChange={(ev) => {
                                    const id = ev.target.value;
                                    if (!id) return;
                                    updateEntryById(e.id, { model: id, vision: isLikelyVisionModel(id) });
                                  }}
                                  className="h-10 w-full rounded-[12px] border border-border bg-card px-3 text-[12.5px] text-ink outline-none"
                                >
                                  <option value="">从接口返回的模型中选择…</option>
                                  {fetchedModels[e.id].map((id) => <option key={id} value={id}>{id}</option>)}
                                </select>
                              ) : null}
                              <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-card px-3 py-2.5">
                                <div className="min-w-0">
                                  <p className="text-[12.5px] font-semibold text-ink">支持图片 / 报告识别</p>
                                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-faint">
                                    开启后才能在问小保上传病历与检查报告（模型本身需为视觉 / 多模态模型）
                                  </p>
                                </div>
                                <Switch
                                  checked={modelSupportsVision(e)}
                                  onCheckedChange={(v) => updateEntryById(e.id, { vision: v })}
                                  aria-label="支持图片识别"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label>接口地址（OpenAI 兼容）</Label>
                                <Input className="h-11" value={e.baseUrl} onChange={(ev) => updateEntryById(e.id, { baseUrl: ev.target.value })} placeholder="https://…" />
                              </div>
                              <div className="space-y-1">
                                <Label>API Key</Label>
                                <Input className="h-11" type="password" value={e.apiKey} onChange={(ev) => updateEntryById(e.id, { apiKey: ev.target.value })} placeholder="粘贴你的 API Key" />
                              </div>
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => saveModel(e)}
                                  className="cta-grad h-9 rounded-full px-4 text-[12.5px] font-semibold"
                                >
                                  保存此模型
                                </button>
                                <button
                                  type="button"
                                  disabled={!usable || testingId === e.id}
                                  onClick={() => void testModel(e)}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-ink-soft active:scale-[0.97] disabled:opacity-40"
                                >
                                  {testingId === e.id ? <Loader2 className="size-3.5 animate-spin" /> : null}
                                  {testingId === e.id ? '测试中…' : '测试连通性'}
                                </button>
                                <button
                                  type="button"
                                  disabled={!usable || visionTestingId === e.id}
                                  onClick={() => void testVision(e)}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-ink-soft active:scale-[0.97] disabled:opacity-40"
                                >
                                  {visionTestingId === e.id ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />}
                                  {visionTestingId === e.id ? '测试识图中…' : '测试识图'}
                                </button>
                                <button
                                  type="button"
                                  disabled={active}
                                  onClick={() => setActiveModel(e.id)}
                                  className="h-9 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-ink-soft active:scale-[0.97] disabled:opacity-40"
                                >
                                  {active ? '当前默认' : '设为默认'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => duplicateModel(e)}
                                  className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-card px-3 text-[12.5px] font-semibold text-ink-soft active:scale-[0.97]"
                                >
                                  <Copy className="size-3.5" /> 复制配置
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeModel(e.id)}
                                  className="ml-auto inline-flex h-9 items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-destructive active:scale-[0.97]"
                                >
                                  <Trash2 className="size-3.5" /> 删除
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={addModel}
              className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-primary/40 bg-primary-soft text-[13px] font-semibold text-primary active:scale-[0.99]"
            >
              <Plus className="size-4" /> 添加模型
            </button>
          </div>
        </Section>

        {/* 提示与通知：系统只负责到期提醒，其余提醒统一收在顶栏铃铛 */}
        <Section title="提醒与通知">
          <div className="m-card overflow-hidden">
            <SettingRow
              icon={<BellRing className="size-[18px]" />}
              label="复查到期通知"
              summary={notifyEnabled ? '到期当天通过系统横幅 / 通知栏提醒' : '已关闭系统通知，仅保留应用内铃铛'}
              right={(
                <Switch
                  checked={notifyEnabled}
                  aria-label="复查到期通知"
                  onCheckedChange={(v) => {
                    haptic();
                    setNotifyEnabled(v);
                    if (v) void scheduleUpcomingFollowups();
                    else { void clearScheduledFollowups(); toast('已关闭复查到期系统通知'); }
                  }}
                />
              )}
            />
            <div className="mx-4 h-px bg-border" />
            <SettingRow
              icon={<VolumeX className="size-[18px]" />}
              label="静默时段"
              summary={quietEnabled ? `${quietStart}–${quietEnd} 不弹提醒（时区跟随系统）` : '已关闭'}
              right={(
                <Switch
                  checked={quietEnabled}
                  aria-label="静默时段"
                  onCheckedChange={(v) => { haptic(); setQuietEnabled(v); }}
                />
              )}
            />
            {quietEnabled && (
              <>
                <div className="mx-4 h-px bg-border" />
                <div className="flex items-center gap-3 px-4 py-3">
                  <label className="flex flex-1 items-center gap-2 text-[12.5px] text-ink-soft">
                    开始
                    <Input
                      type="time"
                      value={quietStart}
                      onChange={(e) => setQuietStart(e.target.value || '21:00')}
                      className="h-9 flex-1 rounded-xl text-[13px]"
                      aria-label="静默时段开始时间"
                    />
                  </label>
                  <label className="flex flex-1 items-center gap-2 text-[12.5px] text-ink-soft">
                    结束
                    <Input
                      type="time"
                      value={quietEnd}
                      onChange={(e) => setQuietEnd(e.target.value || '08:00')}
                      className="h-9 flex-1 rounded-xl text-[13px]"
                      aria-label="静默时段结束时间"
                    />
                  </label>
                </div>
              </>
            )}
          </div>
          <p className="px-1.5 text-[11px] leading-relaxed text-ink-faint">
            应用内铃铛始终可靠；部分手机省电策略可能延后系统通知，可在系统设置里允许自启动 / 关闭省电限制。
          </p>
        </Section>

        {/* 设置行 */}
        <Section title="显示与隐私">
          <div className="m-card overflow-hidden">
            <SettingRow
              icon={<TypeIcon className="size-[18px]" />}
              label="字号模式"
              summary={uiTextScale === 'large' ? '大字模式' : '标准字号'}
              onClick={() => toggleRow('textScale')}
              expanded={openRow === 'textScale'}
            />
            <RowBody open={openRow === 'textScale'}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12px] leading-relaxed text-ink-faint">大字模式把全站字号放大 12%，适合长时间看屏</p>
                <div className="flex shrink-0 overflow-hidden rounded-full border border-border">
                  {([['normal', '标准'], ['large', '大字']] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => { haptic(); setTextScale(key); }}
                      className={cn(
                        'h-8 px-3 text-[12.5px] font-semibold transition-colors',
                        uiTextScale === key ? 'bg-primary text-primary-foreground' : 'bg-card text-ink-soft',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </RowBody>

            <div className="border-t border-border" />
            <SettingRow
              icon={<ShieldCheck className="size-[18px]" />}
              label="客户姓名脱敏"
              summary={uiMaskNames ? '已开启 · 列表显示为「张**」' : '已关闭 · 显示全名'}
              right={(
                <Switch
                  checked={uiMaskNames}
                  onCheckedChange={(v) => { haptic(); setMaskNames(v); toast.success(v ? '已开启姓名脱敏' : '已关闭姓名脱敏'); }}
                  aria-label="客户姓名脱敏"
                />
              )}
            />
          </div>
        </Section>

        <Section title="权限与安全">
          <div className="m-card overflow-hidden">
            <SettingRow
              icon={<KeyRound className="size-[18px]" />}
              label={pinEnabled ? '进入密码（已设置）' : '进入密码（未设置）'}
              summary="仅用于角色切换验证"
              onClick={() => toggleRow('pin')}
              expanded={openRow === 'pin'}
            />
            <RowBody open={openRow === 'pin'}>
              <div className={cn('grid gap-3', pinEnabled && 'grid-cols-2')}>
                {pinEnabled && (
                  <div className="space-y-1">
                    <Label>原密码</Label>
                    <Input className="h-12" type="password" inputMode="numeric" value={pinOld} onChange={(e) => setPinOld(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                  </div>
                )}
                <div className="space-y-1">
                  <Label>{pinEnabled ? '新密码（4-6 位数字）' : '设置密码（4-6 位数字）'}</Label>
                  <Input className="h-12" type="password" inputMode="numeric" value={pinNew} onChange={(e) => setPinNew(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                </div>
              </div>
              <button
                type="button"
                className="cta-grad mt-3 h-10 rounded-full px-5 text-[13px] font-semibold disabled:opacity-50"
                disabled={pinNew.length === 0 || (pinEnabled && pinOld.length === 0)}
                onClick={() => void submitChangePin()}
              >
                {pinEnabled ? '更新密码' : '设置密码'}
              </button>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-faint">应用打开无需密码。密码仅用于角色切换验证，哈希后落本机库；忘记密码可清空数据重置。</p>
            </RowBody>

            <div className="border-t border-border" />
            <SettingRow
              icon={<Users className="size-[18px]" />}
              label="角色权限"
              summary={`当前：${ROLE_META[role].label}模式 · ${ROLE_META[role].desc}`}
              onClick={() => toggleRow('role')}
              expanded={openRow === 'role'}
            />
            <RowBody open={openRow === 'role'}>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(ROLE_META) as AppRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { haptic(); setRoleConfirm(r); }}
                    className={cn(
                      'h-10 rounded-full border text-[13px] font-semibold transition-colors',
                      r === role ? 'border-transparent bg-primary-soft text-primary' : 'border-border bg-background text-ink-soft',
                    )}
                  >
                    {ROLE_META[r].label}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-faint">设置密码后切换角色需验证；未设置可直接切换。应用启动不要求密码。</p>
            </RowBody>
          </div>
        </Section>

        <Section title="数据管理">
          <div className="m-card overflow-hidden">
            <SettingRow
              icon={<IcShield size={18} />}
              label="备份与恢复"
              summary={persist.lastSavedAt ? `上次保存 ${fmtDateTime(persist.lastSavedAt)}` : '尚未保存'}
              onClick={() => toggleRow('backup')}
              expanded={openRow === 'backup'}
            />
            <RowBody open={openRow === 'backup'}>
              <p className="break-all text-[11.5px] leading-relaxed text-ink-faint">数据文件：{dbPath || '读取中…'}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void exportBackup()} className="h-9 rounded-full border border-border bg-background px-4 text-[12.5px] font-semibold text-ink active:scale-[0.97]">
                  导出备份（.db）
                </button>
                <label>
                  <input
                    type="file"
                    accept=".db,.sqlite,.sqlite3"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void importBackup(f);
                      e.target.value = '';
                    }}
                  />
                  <span className="inline-flex h-9 cursor-pointer items-center rounded-full border border-border bg-background px-4 text-[12.5px] font-semibold text-ink active:scale-[0.97]">恢复备份</span>
                </label>
                <button type="button" onClick={() => void persistNow(true).then(() => toast.success('已保存到磁盘'))} className="h-9 rounded-full border border-border bg-background px-4 text-[12.5px] font-semibold text-ink active:scale-[0.97]">
                  立即保存
                </button>
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-faint">恢复前会先校验备份文件（文件头 / 完整性 / 版本 / 行数），验不过直接拦下。</p>
            </RowBody>

            <div className="border-t border-border" />
            <SettingRow
              icon={<Trash2 className="size-[18px]" />}
              label="清空数据"
              tone="destructive"
              summary="按类别软删除，知识库始终保留"
              onClick={() => toggleRow('clear')}
              expanded={openRow === 'clear'}
            />
            <RowBody open={openRow === 'clear'}>
              <div className="grid gap-2 sm:grid-cols-2">
                {CLEAR_CATEGORIES.map((c) => (
                  <label key={c.key} className="flex items-start gap-2 rounded-[14px] border border-border bg-background p-2.5 text-[12.5px]">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-primary"
                      checked={clearCats.includes(c.key)}
                      onChange={(e) => setClearCats((s) => (e.target.checked ? [...s, c.key] : s.filter((k) => k !== c.key)))}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{c.label}</span>
                      <span className="mt-0.5 block leading-relaxed text-ink-faint">{c.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-2.5 flex items-start gap-2 rounded-[14px] border border-primary/15 bg-primary-soft/60 px-3 py-2.5 text-[11.5px] leading-relaxed text-ink-soft">
                <BookOpen className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>
                  <b className="font-semibold text-ink">核保知识库 {counts.knowledge.toLocaleString()} 条不会被清空</b>
                  <span className="mt-0.5 block text-ink-faint">知识库随版本内置，是固定数据资产；清空数据只影响案例、日志和设置。</span>
                </span>
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  disabled={clearCats.length === 0}
                  onClick={() => setClearDialog(true)}
                  className="h-9 rounded-full bg-destructive px-4 text-[12.5px] font-semibold text-destructive-foreground disabled:opacity-50"
                >
                  清空所选类别
                </button>
              </div>
            </RowBody>

            <div className="border-t border-border" />
            <SettingRow
              icon={<ScrollText className="size-[18px]" />}
              label="操作日志"
              summary={`${logs.length} 条记录`}
              onClick={() => toggleRow('logs')}
              expanded={openRow === 'logs'}
            />
            <RowBody open={openRow === 'logs'}>
              <div className="mb-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void exportDiag()}
                  className="h-8 rounded-full border border-border bg-card px-3 text-[12px] font-semibold text-ink-soft active:scale-[0.97]"
                >
                  导出诊断日志
                </button>
                <button
                  type="button"
                  disabled={logs.length === 0}
                  onClick={() => { pruneOldLogs(30); reloadAll(); toast.success('已清理 30 天前日志'); }}
                  className="h-8 rounded-full border border-border bg-card px-3 text-[12px] font-semibold text-ink-soft active:scale-[0.97] disabled:opacity-40"
                >
                  清理 30 天前
                </button>
              </div>
              <LogExplorer
                rows={logs.map((l) => ({ id: l.id, action: l.action, detail: l.detail, time: fmtDateTime(l.created_at) }))}
              />
            </RowBody>
          </div>
        </Section>

        <Section title="帮助与关于">
          <div className="m-card overflow-hidden">
            <SettingRow
              icon={<Sparkles className="size-[18px]" />}
              label="检查更新"
              summary={`当前版本 v${APP_VERSION}`}
              onClick={() => { haptic(); void checkUpdate(true); }}
              right={checkingUpdate
                ? <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
                : <IcChevronRight size={18} className="shrink-0 text-ink-faint" />}
            />
            <div className="border-t border-border" />
            <SettingRow
              icon={<BookOpen className="size-[18px]" />}
              label="使用指南"
              summary="快速上手 · 常见问题 · 更新记录"
              onClick={() => { haptic(); navigate('/guide'); }}
              right={<IcChevronRight size={18} className="shrink-0 text-ink-faint" />}
            />
            <div className="border-t border-border" />
            <SettingRow
              icon={<Globe className="size-[18px]" />}
              label="官方网站"
              summary="zptheme.com · 子佩工作室"
              onClick={() => { haptic(); navigate('/official'); }}
              right={<IcChevronRight size={18} className="shrink-0 text-ink-faint" />}
            />
          </div>
        </Section>

        <p className="px-2 pb-2 text-center text-[11.5px] leading-relaxed text-ink-faint">
          {ROLE_META[role].label}模式 · 结论仅供展业沟通参考，正式核保以保险公司为准
        </p>
      </div>

      <ConfirmDialog
        open={roleConfirm !== null}
        title={`切换为「${roleConfirm ? ROLE_META[roleConfirm].label : ''}」模式？`}
        description={roleConfirm ? ROLE_META[roleConfirm].desc : ''}
        confirmText={pinEnabled ? '验证并切换' : '确认切换'}
        onOpenChange={(o) => { if (!o) { setRoleConfirm(null); setRolePin(''); } }}
        onConfirm={() => void submitSwitchRole()}
      >
        {pinEnabled && (
          <div className="space-y-1 pt-2">
            <Label>进入密码</Label>
            <Input className="h-12" type="password" inputMode="numeric" value={rolePin} onChange={(e) => setRolePin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={clearDialog}
        title="确认清空所选类别？"
        description={`将清空：${clearCats.map((c) => CLEAR_CATEGORIES.find((x) => x.key === c)?.label).join('、')}。核保知识库不会被清空，建议先导出备份。`}
        confirmText="确认清空"
        destructive
        onOpenChange={setClearDialog}
        onConfirm={doClear}
      />
    </div>
  );
}