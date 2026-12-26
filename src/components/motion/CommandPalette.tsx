// CommandPalette —— 全局命令面板（beUI Command Palette 等价实现）。
// 桌面按 Ctrl/⌘+K 或点顶栏搜索框唤起；移动端可从工作台搜索入口唤起。
// 一个输入框同时搜：快捷操作、页面、案例、本地核保知识库（searchUwDiseases），并可把任意输入直接交给「问小保」。
// 键盘：↑↓ 选择 / Enter 打开 / Esc 关闭。
// EXPORTS: CommandPalette, openCommandPalette
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Bot, FolderSearch, PlusCircle, Search, Sparkles } from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { searchUwDiseases } from '@/db/repositories';
import { useOverlayBack } from '@/lib/overlayStack';
import { NAV_ITEMS } from '@/lib/nav';
import { can } from '@/lib/auth';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { AnimatedEmpty } from './AnimatedEmpty';
import { SPRING } from './presets';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';

/** 从任何地方唤起命令面板（工作台搜索框、顶栏按钮、快捷键都走这里） */
export function openCommandPalette(): void {
  window.dispatchEvent(new CustomEvent('uw:command-palette'));
}

interface CmdItem {
  id: string;
  label: string;
  desc?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CmdGroup {
  label: string;
  items: CmdItem[];
}

export function CommandPalette() {
  const navigate = useNavigate();
  const role = useAppStore((s) => s.role);
  const ready = useAppStore((s) => s.ready);
  const cases = useAppStore((s) => s.data.cases);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const dragControls = useDragControls();
  useOverlayBack(open, () => setOpen(false));

  // 快捷键与外部唤起
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('uw:command-palette', onOpen as EventListener);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('uw:command-palette', onOpen as EventListener);
    };
  }, []);

  React.useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const go = React.useCallback(
    (path: string) => {
      haptic();
      navigate(path);
      setOpen(false);
    },
    [navigate],
  );

  const groups = React.useMemo<CmdGroup[]>(() => {
    const q = query.trim();
    const ql = q.toLowerCase();
    const match = (...fields: (string | undefined)[]) =>
      !ql || fields.some((f) => (f ?? '').toLowerCase().includes(ql));

    const out: CmdGroup[] = [];
    const admin = can(role, 'admin');

    // 快捷操作
    const actions: CmdItem[] = [
      {
        id: 'act:new',
        label: '新建核保案例',
        desc: '录疾病与投保计划，1 分钟出初评',
        icon: <PlusCircle className="size-4" />,
        run: () => go('/cases/new'),
      },
      {
        id: 'act:kb',
        label: '检索核保知识库',
        desc: '按病种查核保口径与告知要点',
        icon: <BookOpen className="size-4" />,
        run: () => go('/knowledge'),
      },
      {
        id: 'act:ai',
        label: '问小保（AI 核保问答）',
        desc: '大模型对话，解释结论与告知要点',
        icon: <Bot className="size-4" />,
        run: () => go('/ai-chat'),
      },
    ].filter((a) => match(a.label, a.desc));
    if (actions.length) out.push({ label: '快捷操作', items: actions });

    // 页面
    const pages: CmdItem[] = NAV_ITEMS.filter((n) => (!n.adminOnly || admin) && match(n.label, n.desc)).map((n) => {
      const Icon = n.icon;
      return {
        id: `page:${n.path}`,
        label: n.label,
        desc: n.desc,
        icon: <Icon className="size-4" />,
        run: () => go(n.path),
      };
    });
    if (pages.length) out.push({ label: '页面', items: pages });

    // 案例（按姓名 / 疾病 / 险种）
    const caseHits = cases
      .filter((c) => match(c.applicant_name, c.disease_name, c.apply_product))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, q ? 6 : 4)
      .map<CmdItem>((c) => ({
        id: `case:${c.id}`,
        label: `${c.applicant_name} · ${c.disease_name}`,
        desc: `${c.apply_product || '未选险种'} · ${c.status === 'done' ? '已评估' : c.status === 'archived' ? '已归档' : '待评估'}`,
        icon: <FolderSearch className="size-4" />,
        run: () => go(`/cases/${c.id}`),
      }));
    if (caseHits.length) out.push({ label: q ? '案例' : '最近案例', items: caseHits });

    // 知识库（需要至少 1 个字符，避免全表扫描无意义）
    if (ready && q.length >= 1) {
      try {
        const diseases = searchUwDiseases(q, 6);
        const kbItems = diseases.map<CmdItem>((d) => ({
          id: `kb:${d.id}`,
          label: d.name,
          desc: `${d.category || '未分类'}${d.advice ? ' · 有核保建议' : ''}`,
          icon: <BookOpen className="size-4" />,
          run: () => go(`/knowledge?q=${encodeURIComponent(d.name)}`),
        }));
        if (kbItems.length) out.push({ label: '核保知识库', items: kbItems });
      } catch {
        // 数据库尚未就绪时静默跳过
      }
    }

    // 带着问题去问小保
    if (q.length >= 2) {
      out.push({
        label: '问一问',
        items: [
          {
            id: 'ai:ask',
            label: `问小保：${q}`,
            desc: '把这个问题直接带进 AI 问答',
            icon: <Sparkles className="size-4" />,
            run: () => go(`/ai-chat?q=${encodeURIComponent(q)}`),
          },
        ],
      });
    }

    return out;
  }, [query, cases, role, ready, go]);

  const flat = React.useMemo(() => groups.flatMap((g) => g.items), [groups]);

  React.useEffect(() => {
    setActive(0);
  }, [query]);

  // 高亮项滚进可视区
  React.useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (flat.length ? Math.min(flat.length - 1, i + 1) : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = flat[active];
      if (it) {
        haptic();
        it.run();
      }
    }
  };

  let cursor = -1;
  const footerLabel = flat[active]?.label;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-[80] bg-[hsl(244_47%_20%_/_0.38)] backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              />
            </DialogPrimitive.Overlay>

            <div className="pointer-events-none fixed inset-0 z-[80] flex justify-center px-3 pt-[9vh] sm:pt-[12vh]">
              <DialogPrimitive.Content asChild forceMount>
                <motion.div
                  ref={panelRef}
                  drag="y"
                  dragControls={dragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.35 }}
                  onDragEnd={(_, info) => {
                    if (shouldDismissSwipe(info, panelRef.current)) setOpen(false);
                  }}
                  initial={{ opacity: 0, scale: 0.96, y: -10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: -8 }}
                  transition={SPRING}
                  style={{ transformOrigin: 'top center' }}
                  className="pointer-events-auto flex h-fit max-h-[76vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-card-border bg-popover shadow-[var(--shadow-panel)] outline-none"
                >
                  <div
                    aria-hidden
                    className="mx-auto flex h-6 w-full shrink-0 touch-none items-center justify-center pt-1.5 sm:hidden"
                    onPointerDown={(e) => startSwipeDown(e, panelRef.current, dragControls, { zone: 32 })}
                  >
                    <div className="h-1 w-9 rounded-full bg-border" />
                  </div>
                  <DialogPrimitive.Title className="sr-only">搜索与快捷操作</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">
                    输入关键词搜索页面、案例与疾病核保口径，或直接把问题交给问小保
                  </DialogPrimitive.Description>

                  <div className="flex items-center gap-2 border-b border-border/70 px-3.5 py-3">
                    <Search className="size-4 shrink-0 text-ink-faint" />
                    <input
                      autoFocus
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={onKeyDown}
                      placeholder="搜索页面 / 案例 / 疾病口径，或直接问小保…"
                      enterKeyHint="search"
                      className="min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink outline-none placeholder:text-ink-faint"
                    />
                    <kbd className="hidden rounded-md border border-border bg-panel-2 px-1.5 py-0.5 text-[0.625rem] text-ink-faint sm:block">
                      ESC
                    </kbd>
                  </div>

                  <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
                    {flat.length === 0 ? (
                      <AnimatedEmpty
                        compact
                        icon={<Search />}
                        title="没有匹配结果"
                        desc="换个更短的词试试，或直接输入问题回车，让小保来答"
                      />
                    ) : (
                      groups.map((g) => (
                        <div key={g.label} className="mb-1">
                          <p className="px-2.5 pb-1 pt-2 text-[0.6875rem] font-semibold text-ink-faint">{g.label}</p>
                          {g.items.map((it) => {
                            cursor += 1;
                            const idx = cursor;
                            const isActive = idx === active;
                            return (
                              <button
                                key={it.id}
                                type="button"
                                data-cmd-idx={idx}
                                onPointerEnter={() => setActive(idx)}
                                onClick={() => {
                                  haptic();
                                  it.run();
                                }}
                                className={cn(
                                  'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                                  isActive ? 'bg-primary/10' : 'hover:bg-panel-2',
                                )}
                              >
                                <span
                                  className={cn(
                                    'flex size-8 shrink-0 items-center justify-center rounded-lg',
                                    isActive ? 'bg-primary text-primary-foreground' : 'bg-panel-2 text-ink-soft',
                                  )}
                                >
                                  {it.icon}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[0.8125rem] font-semibold text-ink">{it.label}</span>
                                  {it.desc ? (
                                    <span className="mt-0.5 block truncate text-[0.6875rem] text-ink-faint">{it.desc}</span>
                                  ) : null}
                                </span>
                                <ArrowRight
                                  className={cn(
                                    'size-3.5 shrink-0 transition-opacity',
                                    isActive ? 'text-primary opacity-100' : 'opacity-0',
                                  )}
                                />
                              </button>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3.5 py-2 text-[0.6875rem] text-ink-faint">
                    <span className="hidden min-w-0 items-center gap-1 sm:flex">
                      <kbd className="rounded border border-border bg-panel-2 px-1">↑</kbd>
                      <kbd className="rounded border border-border bg-panel-2 px-1">↓</kbd>
                      选择
                      <kbd className="ml-1 rounded border border-border bg-panel-2 px-1">↵</kbd>
                      打开
                    </span>
                    <span className="truncate sm:max-w-[52%]">{footerLabel ? `回车打开：${footerLabel}` : '输入关键词检索'}</span>
                  </div>
                </motion.div>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

export default CommandPalette;