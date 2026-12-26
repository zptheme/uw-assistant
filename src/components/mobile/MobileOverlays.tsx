// 移动端全局浮层：提醒面板（铃铛）与全局搜索（放大镜）。
// 标题栏（AppBar）上的两个图标按钮通过 openNotifications() / openSearchSheet() 唤起；
// Layout 里只挂一份 <MobileOverlays />。面板从底部弹起（圆角 + 抓手 + 下拉关闭），
// 对应 beUI 移动端的通知 / 命令面板范式。
// 全局搜索 = beUI Command Palette 的移动端形态：一个输入框同时搜
// 快捷操作、页面、案例、核保知识库，并可直接把问题交给「问小保」；支持 ↑↓ / Enter。
// 页内不再各放搜索框，统一从顶栏放大镜进入这里。
// EXPORTS: MobileOverlays, openNotifications, openSearchSheet, closeMobileSheet
import * as React from 'react';
import { useSyncExternalStore } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  BellOff, CalendarClock, Check, CheckCheck, ChevronRight, Clock, FileWarning, Search, Sparkles, X,
} from 'lucide-react';
import { useOverlayBack } from '@/lib/overlayStack';
import { applyFollowupAction } from '@/lib/notificationEvents';
import { useAppStore } from '@/stores/app-store';
import { searchUwDiseases } from '@/db/repositories';
import { NAV_ITEMS } from '@/lib/nav';
import { can } from '@/lib/auth';
import { useNoticeItems, type NoticeItem, type NoticeKind } from './notices';
import { AnimatedEmpty, SegmentedTabs, highlightMatch } from '@/components/motion';
import { maskName } from '@/domain/masking';
import { usePref } from '@/lib/prefs';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { EASE_OUT } from '@/lib/motion';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';
import { IcArrowRight, IcPlusRing, IcSearch, IcSpark, IcFolder } from '@/components/icons';

/* ── 外部状态：哪块面板开着 ─────────────────────────────── */
type SheetKind = 'notifications' | 'search' | null;
let sheetKind: SheetKind = null;
const listeners = new Set<() => void>();
function setSheet(v: SheetKind) {
  if (sheetKind === v) return;
  sheetKind = v;
  listeners.forEach((l) => l());
}
export const openNotifications = () => setSheet('notifications');
export const openSearchSheet = () => setSheet('search');
export const closeMobileSheet = () => setSheet(null);
function useSheetKind(): SheetKind {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => sheetKind,
  );
}

/* ── 底部面板外壳：圆角 + 抓手 + 下拉关闭 ───────────────── */
function Sheet({
  onClose,
  label,
  children,
  full,
}: {
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  const dragControls = useDragControls();
  const panelRef = React.useRef<HTMLDivElement>(null);
  useOverlayBack(true, onClose);
  return (
    <div className="m-sheet-root" role="dialog" aria-modal="true" aria-label={label}>
      <motion.div
        className="m-sheet-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.div
        ref={panelRef}
        className={cn('m-sheet-panel', full ? 'is-full' : 'is-auto')}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.35 }}
        onPointerDown={(e) => startSwipeDown(e, panelRef.current, dragControls, { zone: 96 })}
        onDragEnd={(_, info) => {
          if (shouldDismissSwipe(info, panelRef.current)) onClose();
        }}
      >
        <div
          className="m-sheet-handle-hit"
          aria-hidden
        >
          <div className="m-sheet-handle" />
        </div>
        {children}
      </motion.div>
    </div>
  );
}

/* ── 提醒面板 ─────────────────────────────────────────── */
function NotificationsSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { allItems, unread, markRead } = useNoticeItems();
  const [tab, setTab] = React.useState<'all' | NoticeKind>('all');
  const followupCount = unread.filter((i) => i.kind === 'followup').length;
  const disclosureCount = unread.filter((i) => i.kind === 'disclosure').length;
  const shown = tab === 'all' ? unread : unread.filter((i) => i.kind === tab);

  const openItem = (it: NoticeItem) => {
    haptic();
    markRead([it.id]);
    onClose();
    navigate(it.to);
  };

  return (
    <Sheet onClose={onClose} label="提醒">
      <div className="flex touch-none select-none items-center justify-between gap-2 px-4 pb-2 pt-1">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[1.125rem] font-semibold text-ink">提醒</h2>
          <span className="text-[0.75rem] text-ink-faint">{unread.length > 0 ? `${unread.length} 条待处理` : '都处理完了'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={unread.length === 0}
            onClick={() => { haptic(); markRead(unread.map((i) => i.id)); }}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[0.75rem] font-medium text-ink-soft active:scale-[0.97] disabled:opacity-40"
          >
            <CheckCheck className="size-3.5" /> 全部已读
          </button>
          <button type="button" aria-label="关闭" className="app-bar-btn" onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="px-4 pb-2">
        <SegmentedTabs
          ariaLabel="提醒类型"
          value={tab}
          onChange={(v) => { haptic(); setTab(v as 'all' | NoticeKind); }}
          items={[
            { value: 'all', label: '全部', count: unread.length },
            { value: 'followup', label: '复查', count: followupCount },
            { value: 'disclosure', label: '缺资料', count: disclosureCount },
          ]}
        />
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-1">
        {shown.length === 0 ? (
          <AnimatedEmpty
            compact
            icon={<BellOff className="size-7 text-ink-faint" />}
            title={allItems.length === 0 ? '暂无提醒' : '这一类都处理完了'}
            desc={allItems.length === 0 ? '有配置待办、复查到期或关键告知缺失时，会在这里提醒你。' : '切换上方分类看看其他项。'}
          />
        ) : (
          <div className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {shown.map((it, i) => (
                <motion.div
                  key={it.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.22, ease: EASE_OUT, delay: i * 0.03 }}
                  className="overflow-hidden rounded-2xl border border-card-border bg-card shadow-[var(--shadow-card)]"
                >
                  <button
                    type="button"
                    onClick={() => openItem(it)}
                    className="flex w-full items-center gap-3 p-3 text-left active:scale-[0.99]"
                  >
                    <span
                      className={cn(
                        'tile-ico is-sm',
                        it.kind === 'followup' ? 't-amber' : it.kind === 'disclosure' ? 't-rose' : 't-violet',
                      )}
                    >
                      {it.kind === 'followup'
                        ? <CalendarClock className="size-[18px]" />
                        : it.kind === 'disclosure'
                          ? <FileWarning className="size-[18px]" />
                          : <Sparkles className="size-[18px]" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.875rem] font-semibold text-ink">{it.title}</span>
                      <span className="mt-0.5 block truncate text-[0.75rem] text-ink-soft">{it.desc}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[0.6875rem] text-ink-faint">{it.meta}</span>
                      <ChevronRight className="ml-auto mt-1 size-4 text-ink-faint" />
                    </span>
                  </button>
                  {it.kind === 'followup' && (
                    <div className="flex items-center gap-2 border-t border-border/60 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => { haptic(); applyFollowupAction('done', it.id.slice(2)); }}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-full bg-success/12 text-[12px] font-semibold text-success active:scale-[0.97]"
                      >
                        <Check className="size-3.5" /> 已处理
                      </button>
                      <button
                        type="button"
                        onClick={() => { haptic(); applyFollowupAction('snooze', it.id.slice(2)); }}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-full bg-muted text-[12px] font-semibold text-ink-soft active:scale-[0.97]"
                      >
                        <Clock className="size-3.5" /> 延后 7 天
                      </button>
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ── 全局搜索（beUI Command Palette 移动端版）────────────── */
const HOT_ASKS = ['甲状腺结节', '高血压', '乙肝携带', '乳腺结节', '糖尿病', '肺结节'];
const RECENT_KEY = 'search.recent.v1';

interface GItem {
  id: string;
  label: string;
  desc?: string;
  /** 自定义标题节点（高亮命中词），没有就用 label */
  title?: React.ReactNode;
  icon: React.ReactNode;
  run: () => void;
}
interface GGroup {
  label: string;
  items: GItem[];
}

function SearchSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const cases = useAppStore((s) => s.data.cases);
  const mask = useAppStore((s) => s.uiMaskNames);
  const role = useAppStore((s) => s.role);
  const ready = useAppStore((s) => s.ready);
  const [kw, setKw] = React.useState('');
  const [active, setActive] = React.useState(0);
  const [recentRaw, setRecentRaw] = usePref<string>(RECENT_KEY, '[]');
  const [recents, setRecents] = React.useState<string[]>([]);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    try {
      const arr = JSON.parse(recentRaw);
      setRecents(Array.isArray(arr) ? (arr as string[]).filter((x) => typeof x === 'string') : []);
    } catch {
      setRecents([]);
    }
  }, [recentRaw]);

  React.useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 260);
    return () => window.clearTimeout(t);
  }, []);

  const saveRecent = React.useCallback((raw: string) => {
    const v = raw.trim();
    if (!v) return;
    setRecentRaw(JSON.stringify([v, ...recents.filter((r) => r !== v)].slice(0, 6)));
  }, [recents, setRecentRaw]);

  const q = kw.trim();
  const go = React.useCallback((to: string) => {
    haptic();
    if (q) saveRecent(q);
    onClose();
    navigate(to);
  }, [q, saveRecent, onClose, navigate]);

  const groups = React.useMemo<GGroup[]>(() => {
    const ql = q.toLowerCase();
    const match = (...fields: (string | undefined)[]) =>
      !ql || fields.some((f) => (f ?? '').toLowerCase().includes(ql));
    const out: GGroup[] = [];
    const admin = can(role, 'admin');

    // 快捷操作（带问题直接问小保时，不再重复列快捷入口）
    const actions: GItem[] = [
      { id: 'act:new', label: '新建核保案例', desc: '录疾病与投保计划，1 分钟出初评', icon: <IcPlusRing size={17} />, run: () => go('/cases/new') },
      { id: 'act:kb', label: '检索核保知识库', desc: '按病种查核保口径与告知要点', icon: <IcSearch size={17} />, run: () => go('/knowledge') },
      { id: 'act:ai', label: '问小保（AI 核保问答）', desc: '大模型对话，解释结论与告知要点', icon: <IcSpark size={17} />, run: () => go('/ai-chat') },
    ].filter((a) => match(a.label, a.desc));
    if (actions.length) out.push({ label: '快捷操作', items: actions });

    // 页面
    const pages: GItem[] = NAV_ITEMS
      .filter((n) => (!n.adminOnly || admin) && match(n.label, n.desc))
      .map((n) => {
        const Icon = n.icon;
        return { id: `page:${n.path}`, label: n.label, desc: n.desc, icon: <Icon className="size-4" />, run: () => go(n.path) };
      });
    if (pages.length) out.push({ label: '页面', items: pages });

    // 案例（按姓名 / 疾病 / 险种）
    const caseHits: GItem[] = cases
      .filter((c) => match(c.applicant_name, c.disease_name, c.apply_product))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, q ? 6 : 4)
      .map((c) => {
        const name = mask ? maskName(c.applicant_name) : c.applicant_name;
        return {
          id: `case:${c.id}`,
          label: `${name} · ${c.disease_name}`,
          title: (
            <>
              {highlightMatch(name, q)}
              <span className="mx-1 text-ink-faint">·</span>
              {highlightMatch(c.disease_name, q)}
            </>
          ),
          desc: `${c.apply_product || '未选险种'} · ${c.status === 'done' ? '已评估' : c.status === 'archived' ? '已归档' : '待评估'}`,
          icon: <IcFolder size={17} />,
          run: () => go(`/cases/${c.id}`),
        };
      });
    if (caseHits.length) out.push({ label: q ? '案例' : '最近案例', items: caseHits });

    // 核保知识库（至少输入 1 个字才查，避免无意义全表扫描）
    if (ready && q.length >= 1) {
      try {
        const kb: GItem[] = searchUwDiseases(q, 6).map((d) => ({
          id: `kb:${d.id}`,
          label: d.name,
          title: highlightMatch(d.name, q),
          desc: `${d.category || '未分类'}${d.advice ? ' · 有核保建议' : ''}`,
          icon: <IcSearch size={17} />,
          run: () => go(`/knowledge?q=${encodeURIComponent(d.name)}`),
        }));
        if (kb.length) out.push({ label: '核保知识库', items: kb });
      } catch {
        // 数据库尚未就绪时静默跳过
      }
    }

    // 带着问题去问小保
    if (q.length >= 2) {
      out.push({
        label: '问一问',
        items: [{
          id: 'ai:ask',
          label: `问小保：${q}`,
          desc: '把这个问题直接带进 AI 问答',
          icon: <IcSpark size={17} />,
          run: () => go(`/ai-chat?q=${encodeURIComponent(q)}`),
        }],
      });
    }
    return out;
  }, [q, cases, role, ready, mask, go]);

  const flat = React.useMemo(() => groups.flatMap((g) => g.items), [groups]);

  React.useEffect(() => { setActive(0); }, [q]);

  React.useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (flat.length ? Math.min(flat.length - 1, i + 1) : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = flat[active] ?? flat[0];
      if (it) { haptic(); it.run(); }
      else if (q) go(`/knowledge?q=${encodeURIComponent(q)}`);
    }
  };

  const showBrowse = !q;
  let cursor = -1;

  return (
    <Sheet onClose={onClose} label="全局搜索" full>
      <div className="px-4 pb-2 pt-1">
        <div className="flex items-center gap-2">
          <div className="app-search h-11 flex-1">
            <IcSearch size={17} className="shrink-0 text-ink-faint" />
            <input
              ref={inputRef}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="搜案例 / 疾病 / 页面，或问小保"
              enterKeyHint="search"
              aria-label="全局搜索"
              className="min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink outline-none placeholder:text-ink-faint"
            />
            {kw && (
              <button type="button" aria-label="清空" onClick={() => { setKw(''); inputRef.current?.focus(); }} className="p-1 text-ink-faint active:scale-90">
                <X className="size-4" />
              </button>
            )}
          </div>
          <button type="button" onClick={onClose} className="h-11 shrink-0 px-1 text-[0.875rem] font-medium text-primary active:opacity-60">
            取消
          </button>
        </div>
      </div>

      <div ref={listRef} className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2">
        {showBrowse && (
          <div className="mb-4 space-y-4">
            {recents.length > 0 && (
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[0.75rem] font-semibold text-ink-faint">最近搜索</h3>
                  <button
                    type="button"
                    onClick={() => { haptic(); setRecentRaw('[]'); }}
                    className="text-[0.75rem] text-ink-faint active:opacity-60"
                  >
                    清空
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recents.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => { haptic(); setKw(r); }}
                      className="h-8 rounded-full border border-border bg-card px-3 text-[0.8125rem] text-ink-soft active:scale-[0.96]"
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section>
              <h3 className="mb-2 text-[0.75rem] font-semibold text-ink-faint">试试这些</h3>
              <div className="flex flex-wrap gap-2">
                {HOT_ASKS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { haptic(); setKw(r); }}
                    className="h-8 rounded-full border border-primary/25 bg-primary-soft px-3 text-[0.8125rem] font-medium text-primary active:scale-[0.96]"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {!showBrowse && flat.length === 0 ? (
          <AnimatedEmpty
            compact
            icon={<Search className="size-7 text-ink-faint" />}
            title={`没有找到「${q}」`}
            desc="换个更短的词试试，或直接回车去知识库查 / 问小保。"
          />
        ) : (
          <div>
            {groups.map((g, gi) => (
              <section key={g.label} className="mb-1">
                <h3 className="px-2.5 pb-1 pt-2 text-[0.6875rem] font-semibold tracking-wide text-ink-faint">{g.label}</h3>
                <div className="flex flex-col">
                  <AnimatePresence initial={false}>
                    {g.items.map((it, i) => {
                      cursor += 1;
                      const idx = cursor;
                      const isActive = idx === active;
                      const delay = Math.min((gi * 2 + i) * 0.025, 0.16);
                      return (
                        <motion.button
                          key={it.id}
                          type="button"
                          layout="position"
                          data-cmd-idx={idx}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.18, ease: EASE_OUT, delay }}
                          onPointerEnter={() => setActive(idx)}
                          onClick={() => { haptic(); it.run(); }}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                            isActive ? 'bg-primary-soft' : 'active:bg-panel-2',
                          )}
                        >
                          <span
                            className={cn(
                              'flex size-8 shrink-0 items-center justify-center rounded-full transition-colors',
                              isActive ? 'cta-grad text-primary-foreground' : 'bg-panel-2 text-ink-soft',
                            )}
                          >
                            {it.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.875rem] font-semibold leading-tight text-ink">{it.title ?? it.label}</span>
                            {it.desc ? (
                              <span className="mt-0.5 block truncate text-[0.75rem] text-ink-faint">{it.desc}</span>
                            ) : null}
                          </span>
                          <IcArrowRight size={15}
                            className={cn(
                              'size-3.5 shrink-0 transition-opacity',
                              isActive ? 'text-primary opacity-100' : 'opacity-0',
                            )}
                          />
                        </motion.button>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/60 px-4 py-2 text-[0.6875rem] text-ink-faint">
        <span className="truncate">{flat[active] ? `回车打开：${flat[active].label}` : '输入关键词，搜遍案例、疾病与页面'}</span>
        <span className="hidden shrink-0 sm:inline">↑↓ 选择 · ↵ 打开</span>
      </div>
    </Sheet>
  );
}

/* ── 总入口：Layout 只挂这一份 ───────────────────────────── */
export function MobileOverlays() {
  const kind = useSheetKind();

  return (
    <AnimatePresence>
      {kind === 'notifications' && <NotificationsSheet key="notifications" onClose={closeMobileSheet} />}
      {kind === 'search' && <SearchSheet key="search" onClose={closeMobileSheet} />}
    </AnimatePresence>
  );
}