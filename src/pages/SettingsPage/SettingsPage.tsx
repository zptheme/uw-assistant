// 设置（保鉴 2.0）：资料卡（小保头像 + 角色 + 案例/评估/资料计数）→ AI 模型多条卡片
// → 设置行（字号 / 姓名脱敏 / 进入密码 / 角色权限 / 备份恢复 / 清空数据 / 操作日志），
// 低频项折叠成行、点开展开完整操作，页面更短更聚焦。不显示更新记录。
// 仅管理员可进；核保员与只读在导航里看不到入口。
// EXPORTS: default SettingsPage
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen, Camera, Check, ChevronDown, Cpu, DatabaseBackup, Globe, KeyRound, Loader2, Plus, ScrollText, ShieldCheck, Sparkles, Trash2, Type as TypeIcon, Users,
} from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { useUpdateStore } from '@/stores/update-store';
import { can, changePin, hasPin, setupPin, verifyPin } from '@/lib/auth';
import { getAiConfig, saveAiConfig } from '@/services/aiConfig';
import { AI_PROVIDERS, entryLabel, isEntryUsable, newModelEntry, type AiConfig, type ModelEntry } from '@/domain/ai';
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
import { AVATAR_PRESETS, DEFAULT_AVATAR, isCustomAvatar, readAvatarFile } from '@/lib/avatar';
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
  const setNickname = useAppStore((s) => s.setNickname);
  const setSignature = useAppStore((s) => s.setSignature);
  const setAvatar = useAppStore((s) => s.setAvatar);
  const persist = usePersistStatus();
  const [cfg, setCfg] = useState<AiConfig>(() => getAiConfig());
  const [nickDraft, setNickDraft] = useState(uiNickname);
  const [sigDraft, setSigDraft] = useState(uiSignature);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<RowKey | null>(null);
  const [dbPath, setDbPath] = useState('');
  const [pinOld, setPinOld] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [roleConfirm, setRoleConfirm] = useState<AppRole | null>(null);
  const [rolePin, setRolePin] = useState('');
  const [pinEnabled, setPinEnabled] = useState(() => hasPin());
  const [clearDialog, setClearDialog] = useState(false);
  const [clearCats, setClearCats] = useState<ClearCategory[]>(['cases']);

  useEffect(() => {
    void dbFilePath().then(setDbPath);
  }, []);

  useEffect(() => { setNickDraft(uiNickname); }, [uiNickname]);
  useEffect(() => { setSigDraft(uiSignature); }, [uiSignature]);

  const commitNickname = () => {
    const next = nickDraft.trim().slice(0, 8) || '核保师';
    if (next !== uiNickname) {
      setNickname(next);
      haptic(8);
      toast.success('昵称已更新');
    } else if (nickDraft !== next) {
      setNickDraft(next);
    }
  };

  const commitSignature = () => {
    const next = sigDraft.trim().slice(0, 24);
    if (next !== uiSignature) {
      setSignature(next);
      haptic(8);
      toast.success(next ? '个性签名已更新' : '已清除个性签名');
    } else if (sigDraft !== next) {
      setSigDraft(next);
    }
  };

  const pickAvatar = (value: string) => {
    if (value === uiAvatar) return;
    haptic();
    setAvatar(value);
    toast.success('头像已更新');
  };

  const uploadAvatar = async (file: File) => {
    setAvatarBusy(true);
    try {
      const dataUrl = await readAvatarFile(file);
      setAvatar(dataUrl);
      haptic(8);
      toast.success('头像已更新');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '头像处理失败，请重试');
    } finally {
      setAvatarBusy(false);
    }
  };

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

        {/* 个性设置：小保头像 / 相册上传 + 昵称 + 个性签名，仅保存在本机 */}
        <Section title="个性设置" action={<span className="text-[11px] text-ink-faint">仅保存在本机</span>}>
          <div className="m-card p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-ink">头像</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-faint">选一个小保机器人，或上传照片自动裁圆</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {isCustomAvatar(uiAvatar) ? (
                  <button
                    type="button"
                    onClick={() => pickAvatar(DEFAULT_AVATAR)}
                    className="h-7 rounded-full border border-border bg-background px-2.5 text-[11px] font-semibold text-ink-soft active:scale-[0.97]"
                  >
                    恢复小保
                  </button>
                ) : null}
                <label
                  title="上传照片"
                  className={cn(
                    'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors active:scale-[0.97]',
                    isCustomAvatar(uiAvatar) ? 'border-primary/30 bg-primary-soft text-primary' : 'border-border bg-background text-ink-soft',
                  )}
                >
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void uploadAvatar(f);
                    }}
                  />
                  {avatarBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                  <span>{isCustomAvatar(uiAvatar) ? '换照片' : '上传照片'}</span>
                </label>
              </div>
            </div>

            <div className="no-scrollbar -mx-1 mt-2.5 flex gap-2 overflow-x-auto px-1 pb-1">
              {AVATAR_PRESETS.map((p) => {
                const v = `robot:${p.id}`;
                const active = uiAvatar === v;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.label}
                    aria-label={p.label}
                    aria-pressed={active}
                    onClick={() => pickAvatar(v)}
                    className={cn(
                      'relative shrink-0 rounded-full transition-transform active:scale-95',
                      active && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                    )}
                  >
                    <UserAvatar value={v} size={46} />
                    {active ? (
                      <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
                        <Check className="size-2.5" strokeWidth={3.2} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-3.5 grid gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label>昵称</Label>
                  <span className="text-[10.5px] tabular-nums text-ink-faint">{nickDraft.length}/8</span>
                </div>
                <Input
                  className="h-11"
                  value={nickDraft}
                  maxLength={8}
                  onChange={(e) => setNickDraft(e.target.value)}
                  onBlur={commitNickname}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  placeholder="核保师"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label>个性签名</Label>
                  <span className="text-[10.5px] tabular-nums text-ink-faint">{sigDraft.length}/24</span>
                </div>
                <Input
                  className="h-11"
                  value={sigDraft}
                  maxLength={24}
                  onChange={(e) => setSigDraft(e.target.value)}
                  onBlur={commitSignature}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  placeholder="选填，如：专业核保，安心展业"
                />
              </div>
              <p className="text-[11px] leading-relaxed text-ink-faint">昵称显示在工作台问候与资料卡；签名留空时不在资料卡展示。</p>
            </div>
          </div>
        </Section>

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
                            {preset?.name ?? '自定义'} · {usable ? '可调用' : '信息未填全'}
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
                                    updateEntryById(e.id, {
                                      provider: v,
                                      baseUrl: p?.baseUrl ?? '',
                                      model: p && p.models.length > 0 && !keepModel ? p.models[0].id : e.model,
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
                                  onChange={(id) => updateEntryById(e.id, { model: id })}
                                />
                              )}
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
                                  disabled={active}
                                  onClick={() => setActiveModel(e.id)}
                                  className="h-9 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-ink-soft active:scale-[0.97] disabled:opacity-40"
                                >
                                  {active ? '当前默认' : '设为默认'}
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