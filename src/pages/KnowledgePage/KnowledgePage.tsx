// 核保知识库（保鉴 2.0 · 对话式检索）：渐变「试试查」卡（SwapText）+ 热门病种胶囊
// → 结果卡（疾病名 + 规则徽章 + 分险种结论 + 要补资料 + 可折叠库内原文 + 复制/分享）
// → 底部白色胶囊输入条 + 渐变圆形发送钮；悬浮「问小保 · 当前病种」胶囊。
// 检索走本地 SQLite（searchUwDiseases），零 AI 依赖；前两条结果完整展开，其余只露病名。
// EXPORTS: default KnowledgePage
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useOverlayBack } from '@/lib/overlayStack';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';
import { toast } from 'sonner';
import { Check, ChevronDown, ChevronUp, Copy, History, Plus, RefreshCw, Star, X } from 'lucide-react';
import { AppBar, Mascot } from '@/components/app';
import { ConclusionBadge } from '@/components/shared';
import { conclusionToneText } from '@/components/shared/conclusionTone';
import {
  AIThinkingLoader,
  AnimatedEmpty,
  MorphTip,
  MorphTipGroup,
  SuggestDropdown,
  SwapText,
  highlightMatch,
  type SuggestItem,
} from '@/components/motion';
import { searchUwDiseases, suggestUwDiseases } from '@/db/repositories';
import { useAppStore } from '@/stores/app-store';
import { CONCLUSION_META, type IUwDisease } from '@/data/types';
import { diseaseProfile } from '@/domain/diseaseProfile';
import { copyWithToast } from '@/lib/clipboard';
import { shareWithToast, buildShareText } from '@/lib/share';
import { haptic } from '@/lib/haptics';
import { readPref, writePref } from '@/lib/prefs';
import { EASE_OUT } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { IcArrowRight, IcSearch, IcWechat, TabKnowledge } from '@/components/icons';

interface KbMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** assistant：本次检索用的关键词（用于结果标题高亮） */
  ask?: string;
  items?: IUwDisease[];
}

interface FavDisease {
  id: string;
  name: string;
}

const RECENT_KEY = 'kb.recent.v1';
const FAV_KEY = 'kb.favorites.v1';
const MAX_RECENT = 8;
const MAX_COMPARE = 4;

const QUICK_ASKS = ['甲状腺结节', '高血压', '乙肝携带', '乳腺结节', '糖尿病', '肺结节'];
let seq = 0;
const mid = () => `kb_${Date.now().toString(36)}_${(seq++).toString(36)}`;

function diseaseText(d: IUwDisease): string {
  const p = diseaseProfile(d);
  const rows: [string, string][] = [
    ['核保关注', p.focus.join('、')],
    ...p.verdicts.map((v) => [v.product, `${CONCLUSION_META[v.tier].label}${v.rate ? `（${v.rate}）` : ''}｜${v.reason}`] as [string, string]),
    ['需要的资料', p.docs.join('、')],
  ];
  if (p.review) rows.push(['可申请复核', p.review]);
  if (!p.template && d.advice) rows.push(['库内原文', d.advice]);
  const tail = /以保险公司/.test(p.note) ? p.note : `${p.note} 正式核保结论以保险公司出具文件为准。`;
  return buildShareText(`${d.name} · 核保参考`, rows, tail);
}

/** 一次问答的回答内容（纯计算，供初始化与追加共用） */
function buildAnswer(q: string): KbMessage {
  const items = searchUwDiseases(q, 5);
  return {
    id: mid(),
    role: 'assistant',
    content: items.length
      ? `为你找到 ${items.length} 条与「${q}」相关的核保参考：`
      : `知识库里暂时没有匹配「${q}」的条目。试试更简短的疾病名，或换一种说法。`,
    ask: q,
    items: items.length ? items : undefined,
  };
}
/** 多病种对比的可分享文本：按病种并列各险种口径、关注点与所需资料 */
function compareText(list: IUwDisease[]): string {
  const lines: string[] = [`【多病种核保对比】${list.map((d) => d.name).join(' vs ')}`];
  for (const d of list) {
    const p = diseaseProfile(d);
    lines.push('', `■ ${d.name}`, `核保关注：${p.focus.join('、') || '—'}`);
    for (const v of p.verdicts) {
      lines.push(`${v.product}：${CONCLUSION_META[v.tier].label}${v.rate ? `（${v.rate}）` : ''}｜${v.reason}`);
    }
    lines.push(`需要资料：${p.docs.join('、') || '—'}`);
  }
  lines.push('', '以上为知识库整理，仅供展业沟通参考，正式核保结论以保险公司出具文件为准。');
  return lines.join('\n');
}

export default function KnowledgePage() {
  const navigate = useNavigate();
  const ready = useAppStore((s) => s.ready);
  const [params] = useSearchParams();
  const initialQ = (params.get('q') ?? '').trim();

  const [messages, setMessages] = useState<KbMessage[]>(() => (
    initialQ ? [{ id: mid(), role: 'user', content: initialQ }, buildAnswer(initialQ)] : []
  ));
  const [input, setInput] = useState('');
  const [searching, setSearching] = useState(false);
  // 最近查询 / 收藏病种（本机偏好持久化）；多病种对比（当前会话内存）
  const [recent, setRecent] = useState<string[]>(() => {
    const base = readPref<string[]>(RECENT_KEY, []);
    if (!initialQ) return Array.isArray(base) ? base.slice(0, MAX_RECENT) : [];
    const next = [initialQ, ...base.filter((x) => x !== initialQ)].slice(0, MAX_RECENT);
    writePref(RECENT_KEY, next);
    return next;
  });
  const [favorites, setFavorites] = useState<FavDisease[]>(() => {
    const base = readPref<FavDisease[]>(FAV_KEY, []);
    return Array.isArray(base) ? base.filter((x) => x && x.id && x.name) : [];
  });
  const [compareMap, setCompareMap] = useState<Record<string, IUwDisease>>({});
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareDiffOnly, setCompareDiffOnly] = useState(false);
  const compareDragControls = useDragControls();
  const comparePanelRef = useRef<HTMLDivElement>(null);
  useOverlayBack(compareOpen, () => setCompareOpen(false));
  // 输入联想：聚焦且有内容时在输入条上方展开；中文输入法组词期间先不查，避免拼音串触发无结果
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  // 前两条默认展开，其余先只露病名，点开再看完整口径
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // 每次「新对话」让在途的检索定时器作废，避免清空后旧回答又冒出来
  const chatRunRef = useRef(0);

  // 悬浮「问小保」把当前病名带过去，省掉再打一遍字
  const lastAnswer = [...messages].reverse().find((m) => m.role === 'assistant');
  const lastAsk = [...messages].reverse().find((m) => m.role === 'user');
  const askTarget = lastAnswer?.items?.[0]?.name || lastAsk?.content || '';

  const scrollToBottom = useCallback((instant = false) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: instant ? 'auto' : 'smooth' });
    });
  }, []);

  // 输入框随内容自增高（单行 52px，最高约 5 行）；增高后让结果区继续贴底
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const before = el.offsetHeight;
    el.style.height = 'auto';
    // 空值固定单行高度，避免长 placeholder 换行把空输入框撑高；高度按整行对齐，封顶 5 行不露半行
    const next = input ? Math.min(el.scrollHeight, 105) : 25;
    el.style.height = `${next}px`;
    el.style.overflowY = input && el.scrollHeight > 105 ? 'auto' : 'hidden';
    if (next > before) scrollToBottom(true);
  }, [input, scrollToBottom]);

  // 软键盘展开/收起会改变可视高度：消息区被压缩后要立刻把最后一条贴回底部
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const pin = () => scrollToBottom(true);
    vv.addEventListener('resize', pin);
    return () => vv.removeEventListener('resize', pin);
  }, [scrollToBottom]);

  /** 点消息区即收起键盘 */
  const closeKeyboard = useCallback(() => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.blur();
  }, []);

  const ask = useCallback((raw?: string) => {
    const q = (raw ?? input).trim();
    if (!q || searching || !ready) return;
    haptic();
    setRecent((prev) => {
      const next = [q, ...prev.filter((x) => x !== q)].slice(0, MAX_RECENT);
      writePref(RECENT_KEY, next);
      return next;
    });
    // 发起检索先收起联想和键盘，把屏幕让给结果
    setSuggestOpen(false);
    setComposing(false);
    inputRef.current?.blur();
    setMessages((prev) => [...prev, { id: mid(), role: 'user', content: q }]);
    setInput('');
    setSearching(true);
    scrollToBottom();
    const run = chatRunRef.current;
    window.setTimeout(() => {
      if (chatRunRef.current !== run) return;
      setMessages((prev) => [...prev, buildAnswer(q)]);
      setSearching(false);
      haptic(8);
      scrollToBottom();
    }, 240);
  }, [input, searching, ready, scrollToBottom]);

  /** 收藏 / 取消收藏病种 */
  const toggleFavorite = useCallback((d: IUwDisease) => {
    haptic();
    setFavorites((prev) => {
      const has = prev.some((x) => x.id === d.id);
      const next = has ? prev.filter((x) => x.id !== d.id) : [{ id: d.id, name: d.name }, ...prev].slice(0, 30);
      writePref(FAV_KEY, next);
      return next;
    });
  }, []);

  /** 加入 / 移出多病种对比（最多 4 个） */
  const toggleCompare = useCallback((d: IUwDisease) => {
    haptic();
    setCompareMap((prev) => {
      if (prev[d.id]) {
        const next = { ...prev };
        delete next[d.id];
        return next;
      }
      if (Object.keys(prev).length >= MAX_COMPARE) {
        toast(`最多同时对比 ${MAX_COMPARE} 个病种`);
        return prev;
      }
      return { ...prev, [d.id]: d };
    });
  }, []);

  /** 新对话：清空当前问答记录、展开状态与输入草稿，回到空态 */
  const newChat = useCallback(() => {
    chatRunRef.current += 1;
    haptic();
    setSearching(false);
    setMessages([]);
    setOpenIds({});
    setInput('');
    setSuggestOpen(false);
    setComposing(false);
    setCompareMap({});
    setCompareOpen(false);
    inputRef.current?.blur();
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const compareList = useMemo(() => Object.values(compareMap), [compareMap]);
  const compareProfiles = useMemo(() => compareList.map((d) => ({ d, p: diseaseProfile(d) })), [compareList]);
  const compareProducts = ['寿险', '重疾险', '医疗险', '防癌险', '意外险'];
  const diffProducts = useMemo(() => compareProducts.filter((prod) => new Set(
    compareProfiles.map(({ p }) => {
      const v = p.verdicts.find((x) => x.product === prod);
      return v ? `${v.tier}|${v.rate ?? ''}` : 'none';
    }),
  ).size > 1), [compareProfiles]);
  const focusHasDiff = useMemo(() => new Set(compareProfiles.map(({ p }) => p.focus.join('、'))).size > 1, [compareProfiles]);
  const docsHasDiff = useMemo(() => new Set(compareProfiles.map(({ p }) => p.docs.join(' · '))).size > 1, [compareProfiles]);
  const hasCompareDiff = diffProducts.length > 0 || focusHasDiff || docsHasDiff;

  /** 热门病种动态排序：最近查过 / 收藏过的病种排前面，其余保持默认顺序 */
  const hotAsks = useMemo(() => {
    const score = (name: string) => {
      let s = 0;
      const ri = recent.findIndex((q) => q.includes(name) || name.includes(q));
      if (ri >= 0) s += (MAX_RECENT - ri) * 2;
      if (favorites.some((f) => f.name === name || f.name.includes(name) || name.includes(f.name))) s += 6;
      return s;
    };
    return QUICK_ASKS.map((name, i) => ({ name, i, s: score(name) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.name);
  }, [recent, favorites]);

  // 输入框聚焦期间给根节点打标：部分 ROM 不触发 kb-open 时也能靠它隐藏底栏、收紧底部空白
  useEffect(() => () => document.documentElement.classList.remove('kb-focus'), []);
  /** 输入联想只查病名，最多 40 条（可上下滑动查看）；随输入实时更新 */
  const suggestions = useMemo<SuggestItem[]>(() => {
    if (!ready || composing || !suggestOpen) return [];
    const q = input.trim();
    if (!q) return [];
    try {
      return suggestUwDiseases(q, 40).map((d) => ({
        id: d.id,
        label: d.name,
        meta: d.category || undefined,
      }));
    } catch {
      return [];
    }
  }, [ready, composing, suggestOpen, input]);

  const pickSuggestion = useCallback((item: SuggestItem) => {
    setSuggestOpen(false);
    ask(item.label);
  }, [ask]);

  const clearInput = () => {
    setInput('');
    setSuggestOpen(false);
    setComposing(false);
    inputRef.current?.focus();
  };

  return (
    <MorphTipGroup>
      <div className="knowledge-screen flex h-full min-h-0 flex-col overflow-hidden">
        <AppBar
          title="核保知识库"
          action={(messages.length > 0 || compareList.length > 0) ? (
            <div className="flex shrink-0 items-center gap-1.5">
              {compareList.length > 0 && (
                <button
                  type="button"
                  onClick={() => { haptic(); setCompareOpen(true); }}
                  aria-label="多病种对比"
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-primary-soft px-2.5 text-[11.5px] font-bold text-primary active:scale-[0.96]"
                >
                  对比 {compareList.length}
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={newChat}
                  aria-label="开始新对话"
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11.5px] font-semibold text-ink-soft active:scale-[0.96]"
                >
                  <RefreshCw className="size-3.5" /> 新对话
                </button>
              )}
            </div>
          ) : undefined}
        />

        <div
          ref={scrollRef}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2"
          onPointerDown={closeKeyboard}
        >
          {messages.length === 0 ? (
            <div className="flex flex-col gap-4 pt-2">
              {/* 空态：渐变「试试查」卡 + 热门病种胶囊 */}
              <div className="today-card !rounded-[24px] !p-4">
                <p className="text-[11.5px] font-semibold opacity-85">试试查</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <SwapText
                    interval={2600}
                    items={['甲状腺结节', '高血压', '乙肝携带', '乳腺结节', '肺结节']}
                    className="text-[22px] font-extrabold tracking-tight"
                  />
                  <button
                    type="button"
                    aria-label="聚焦输入框"
                    onClick={() => document.getElementById('kb-input')?.focus()}
                    className="today-arrow"
                  >
                    <IcSearch size={18} />
                  </button>
                </div>
                <p className="mt-1 text-[11.5px] opacity-80">点下方热门病种，或直接输入</p>
              </div>

              <section>
                <h2 className="mb-2 px-1 text-[13px] font-bold text-ink">热门病种</h2>
                <div className="flex flex-wrap gap-2">
                  {hotAsks.map((s, i) => (
                    <motion.button
                      key={s}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.24, ease: EASE_OUT, delay: i * 0.04 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => ask(s)}
                      className="rounded-full border border-border bg-card px-4 py-2 text-[13px] font-medium text-ink-soft shadow-[0_4px_12px_hsl(240_40%_40%/0.05)] active:text-primary"
                    >
                      {s}
                    </motion.button>
                  ))}
                </div>
              </section>

              {recent.length > 0 && (
                <section>
                  <div className="mb-2 flex items-center justify-between px-1">
                    <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
                      <History className="size-3.5 text-ink-faint" /> 最近查询
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        haptic();
                        setRecent([]);
                        writePref(RECENT_KEY, []);
                      }}
                      className="text-[11.5px] font-medium text-ink-faint active:text-primary"
                    >
                      清空
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => ask(q)}
                        className="rounded-full border border-border bg-card/80 px-3.5 py-1.5 text-[12.5px] font-medium text-ink-soft active:text-primary"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {favorites.length > 0 && (
                <section>
                  <div className="mb-2 flex items-center justify-between px-1">
                    <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
                      <Star className="size-3.5 fill-amber-400 text-amber-500" /> 我的收藏
                    </h2>
                    <span className="text-[11px] text-ink-faint">{favorites.length} 个病种</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {favorites.map((f) => (
                      <span key={f.id} className="inline-flex items-center rounded-full border border-border bg-card/80 pl-3.5 pr-1 text-[12.5px] font-medium text-ink-soft">
                        <button type="button" onClick={() => ask(f.name)} className="py-1.5 pr-1.5 active:text-primary">
                          {f.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`取消收藏 ${f.name}`}
                          onClick={() => {
                            haptic();
                            setFavorites((prev) => {
                              const next = prev.filter((x) => x.id !== f.id);
                              writePref(FAV_KEY, next);
                              return next;
                            });
                          }}
                          className="grid size-5 place-items-center rounded-full text-ink-faint active:scale-90"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </section>
              )}

              <p className="flex items-start gap-1.5 px-1 pt-2 text-[11px] leading-relaxed text-ink-faint">
                <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-full border border-current text-[0.5rem]">i</span>
                回答整理自核保知识库，仅供展业沟通前准备，正式结论以保险公司为准。
              </p>
            </div>
          ) : (
            <div className="space-y-3 pb-1">
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.26, ease: EASE_OUT }}
                    className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
                  >
                    <div className={`min-w-0 ${m.role === 'user' ? 'max-w-[84%]' : 'w-full'}`}>
                      <div
                        className={
                          m.role === 'user'
                            ? 'whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-[image:var(--primary-grad)] px-3.5 py-2.5 text-[13px] leading-relaxed text-primary-foreground shadow-[0_6px_16px_hsl(234_100%_68%/0.24)]'
                            : 'whitespace-pre-wrap break-words rounded-[20px] rounded-bl-md border border-border bg-card px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft shadow-[var(--shadow-card)]'
                        }
                      >
                        {m.content}
                      </div>

                      {m.role === 'assistant' && !m.items && (
                        <AnimatedEmpty
                          compact
                          className="mt-2 rounded-[22px] border border-dashed border-border bg-card/70"
                          icon={<TabKnowledge size={30} className="text-primary" />}
                          title="换个关键词再试"
                          desc="可以只输入疾病名或检查名，例如「甲状腺结节」「肺结节」"
                        />
                      )}

                      {m.items && m.items.length > 0 && (
                        <motion.div layout className="mt-2 space-y-2.5">
                          {m.items.map((d, i) => {
                            const p = diseaseProfile(d);
                            const key = `${m.id}:${d.id}`;
                            const open = i < 2 || !!openIds[key];
                            const toggle = () => {
                              haptic(10);
                              setOpenIds((prev) => ({ ...prev, [key]: !prev[key] }));
                            };

                            if (!open) {
                              const fav = favorites.some((f) => f.id === d.id);
                              const inCompare = !!compareMap[d.id];
                              return (
                                <motion.div
                                  key={d.id}
                                  layout
                                  transition={{ duration: 0.22, ease: EASE_OUT, layout: { duration: 0.24, ease: EASE_OUT } }}
                                  className="m-card flex w-full items-center gap-1.5 px-3 py-2"
                                >
                                  <button
                                    type="button"
                                    onClick={toggle}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
                                  >
                                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">
                                      {highlightMatch(d.name, m.ask ?? '')}
                                    </span>
                                    {p.source === 'disease' ? (
                                      <span className="tag-pill t-violet">病种意见</span>
                                    ) : (
                                      p.familyLabel !== d.name && <span className="tag-pill t-gray">{p.familyLabel}</span>
                                    )}
                                    <span className={cn('shrink-0 text-[11px] font-semibold', conclusionToneText(p.verdicts[0]?.tier ?? 'standard'))}>
                                      {CONCLUSION_META[p.verdicts[0]?.tier ?? 'standard'].label}
                                    </span>
                                    <ChevronDown className="size-4 shrink-0 text-ink-faint" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={fav ? `取消收藏 ${d.name}` : `收藏 ${d.name}`}
                                    aria-pressed={fav}
                                    onClick={() => toggleFavorite(d)}
                                    className="grid size-7 shrink-0 place-items-center rounded-full bg-muted active:scale-90"
                                  >
                                    <Star className={cn('size-3.5', fav ? 'fill-amber-400 text-amber-500' : 'text-ink-faint')} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={inCompare ? `移出对比 ${d.name}` : `加入对比 ${d.name}`}
                                    aria-pressed={inCompare}
                                    onClick={() => toggleCompare(d)}
                                    className={cn(
                                      'grid size-7 shrink-0 place-items-center rounded-full active:scale-90',
                                      inCompare ? 'bg-primary text-primary-foreground' : 'bg-muted text-ink-faint',
                                    )}
                                  >
                                    {inCompare ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                                  </button>
                                </motion.div>
                              );
                            }

                            return (
                              <motion.div
                                key={d.id}
                                layout
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.24, ease: EASE_OUT, delay: i < 2 ? i * 0.06 : 0, layout: { duration: 0.24, ease: EASE_OUT } }}
                                className="m-card p-4"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[16px] font-bold text-ink">{highlightMatch(d.name, m.ask ?? '')}</span>
                                  {p.source === 'disease' ? (
                                    <MorphTip tip="病种意见：按这一病种单独给出的分险种核保口径">
                                      <span className="tag-pill t-violet">病种意见</span>
                                    </MorphTip>
                                  ) : (
                                    p.familyLabel !== d.name && (
                                      <MorphTip tip="病类规则：该病名没有单列意见，按所属病类的通行口径给出参考">
                                        <span className="tag-pill t-gray">{p.familyLabel}</span>
                                      </MorphTip>
                                    )
                                  )}
                                  {p.template && (
                                    <MorphTip tip="ICD 病名：来自 ICD 编码词库的条目，结论按所属病类规则整理">
                                      <span className="tag-pill t-gray">ICD 病名</span>
                                    </MorphTip>
                                  )}
                                  {d.hot > 0 && <span className="tag-pill t-violet">常见</span>}
                                  <div className="ml-auto flex items-center gap-1">
                                    {(() => {
                                      const fav = favorites.some((f) => f.id === d.id);
                                      const inCompare = !!compareMap[d.id];
                                      return (
                                        <>
                                          <button
                                            type="button"
                                            aria-label={fav ? '取消收藏' : '收藏病种'}
                                            aria-pressed={fav}
                                            onClick={() => toggleFavorite(d)}
                                            className="grid size-7 place-items-center rounded-full bg-muted active:scale-90"
                                          >
                                            <Star className={cn('size-3.5', fav ? 'fill-amber-400 text-amber-500' : 'text-ink-faint')} />
                                          </button>
                                          <button
                                            type="button"
                                            aria-label={inCompare ? '移出对比' : '加入对比'}
                                            aria-pressed={inCompare}
                                            onClick={() => toggleCompare(d)}
                                            className={cn(
                                              'inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold active:scale-95',
                                              inCompare ? 'bg-primary text-primary-foreground' : 'bg-muted text-ink-soft',
                                            )}
                                          >
                                            {inCompare ? <Check className="size-3" /> : <Plus className="size-3" />}
                                            对比
                                          </button>
                                        </>
                                      );
                                    })()}
                                    {i >= 2 && (
                                      <button
                                        type="button"
                                        onClick={toggle}
                                        aria-label="收起"
                                        className="inline-flex h-7 items-center gap-0.5 rounded-full bg-muted px-2 text-[11.5px] text-ink-soft"
                                      >
                                        收起 <ChevronUp className="size-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* 关注点：这一病种核保到底看什么 */}
                                <p className="mt-3 text-[11px] font-semibold text-ink-faint">核保关注</p>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {p.focus.map((f) => (
                                    <span key={f} className="rounded-lg bg-primary-soft px-2 py-1 text-[11px] leading-none text-accent-foreground">{f}</span>
                                  ))}
                                </div>

                                {/* 分险种结论：每个险种一句依据 */}
                                <div className="mt-3 space-y-2">
                                  {p.verdicts.map((v) => (
                                    <div key={v.product} className="flex items-start gap-2.5 rounded-2xl bg-muted px-3 py-2.5">
                                      <span className="w-11 shrink-0 pt-0.5 text-[12px] font-bold text-ink-soft">{v.product}</span>
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <ConclusionBadge conclusion={v.tier} className="origin-left scale-90" />
                                          {v.rate && (
                                            <span className="rounded-full bg-card px-2 py-0.5 text-[11px] leading-none text-ink-soft">{v.rate}</span>
                                          )}
                                        </div>
                                        <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">{v.reason}</p>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <p className="mt-3 text-[11px] font-semibold text-ink-faint">需要客户提供</p>
                                <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">{p.docs.join(' · ')}</p>

                                {!p.template && d.advice && (
                                  <details className="mt-3 rounded-2xl bg-muted px-3 py-2.5">
                                    <summary className="cursor-pointer list-none text-[11.5px] font-semibold text-ink-soft">库内原文 · 点开查看</summary>
                                    <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-ink-soft">{d.advice}</p>
                                  </details>
                                )}

                                <p className="mt-2.5 rounded-xl border border-dashed border-border px-3 py-2 text-[11px] leading-relaxed text-ink-faint">
                                  {p.note}
                                </p>

                                {p.review && (
                                  <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-primary-soft px-3 py-2 text-[11.5px] leading-relaxed text-primary">
                                    <RefreshCw className="mt-0.5 size-3 shrink-0" />
                                    <span>可申请复核：{p.review}</span>
                                  </p>
                                )}

                                <div className="mt-3 flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void copyWithToast(diseaseText(d), '已复制核保口径')}
                                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-muted text-[12.5px] font-semibold text-ink-soft active:scale-[0.97]"
                                  >
                                    <Copy className="size-3.5" /> 复制
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void shareWithToast(diseaseText(d), `${d.name} · 核保参考`)}
                                    className="cta-grad inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-semibold active:scale-[0.97]"
                                  >
                                    <IcWechat size={15} /> 分享微信
                                  </button>
                                </div>
                              </motion.div>
                            );
                          })}
                        </motion.div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {searching && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2">
                  <span className="rounded-[20px] rounded-bl-md border border-border bg-card px-3 py-2 text-primary">
                    <AIThinkingLoader variant="scan" />
                  </span>
                  <span className="text-[13px] text-ink-faint">正在检索知识库…</span>
                </motion.div>
              )}
            </div>
          )}
        </div>

        {/* 底部白色胶囊输入条 + 渐变圆形发送钮；联想下拉向上展开 */}
        <div className="kb-input relative z-30 shrink-0 border-t border-border/50 bg-card/80 px-4 pt-2.5 backdrop-blur-xl">
          <form
            onSubmit={(e) => { e.preventDefault(); ask(); }}
            className="app-search kb-search relative border-transparent shadow-[0_10px_26px_hsl(234_80%_60%/0.16)]"
          >
            <textarea
              ref={inputRef}
              id="kb-input"
              rows={1}
              value={input}
              onChange={(e) => { setInput(e.target.value); setSuggestOpen(true); }}
              onFocus={() => { document.documentElement.classList.add('kb-focus'); setSuggestOpen(true); scrollToBottom(true); }}
              onBlur={() => { document.documentElement.classList.remove('kb-focus'); setSuggestOpen(false); setComposing(false); }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(e) => { setComposing(false); setInput(e.currentTarget.value); setSuggestOpen(true); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  ask();
                }
              }}
              placeholder="输入疾病名，如乳腺结节 3 级"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggestions.length > 0}
              aria-label="输入疾病名检索核保知识库"
            />
            <div className="kb-search-tools">
              <IcSearch size={18} className="ml-1 shrink-0 text-ink-faint" />
              <div className="flex items-center gap-1.5">
                {input && (
                  <button
                    type="button"
                    aria-label="清空输入"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={clearInput}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-ink-faint active:scale-90"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  aria-label="发送"
                  disabled={!input.trim() || searching || !ready}
                  className="cta-grad flex size-9 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
                >
                  <IcArrowRight size={18} />
                </button>
              </div>
            </div>
            <SuggestDropdown
              items={suggestions}
              query={input.trim()}
              onPick={pickSuggestion}
              placement="top"
              hint={suggestions.length > 5 ? `共 ${suggestions.length} 个相关词 · 上下滑动查看` : undefined}
            />
          </form>
        </div>

        {/* 多病种对比半屏：portal 到 body，避免被页面层 / 底栏遮挡 */}
        {createPortal(
        <AnimatePresence>
          {compareOpen && compareList.length > 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[85] flex flex-col justify-end bg-black/45 backdrop-blur-[2px]"
              onClick={() => setCompareOpen(false)}
            >
              <motion.div
                ref={comparePanelRef}
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
                drag="y"
                dragControls={compareDragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.35 }}
                onDragEnd={(_, info) => {
                  if (shouldDismissSwipe(info, comparePanelRef.current)) setCompareOpen(false);
                }}
                className="flex max-h-[88%] flex-col overflow-hidden rounded-t-[28px] bg-card shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className="flex h-8 shrink-0 touch-none items-center justify-center"
                  aria-hidden
                  onPointerDown={(e) => startSwipeDown(e, comparePanelRef.current, compareDragControls)}
                >
                  <div className="h-1 w-9 rounded-full bg-border" />
                </div>
                <div
                  className="flex shrink-0 touch-none select-none items-start justify-between gap-2 border-b border-border px-4 pb-3 pt-1"
                  onPointerDown={(e) => startSwipeDown(e, comparePanelRef.current, compareDragControls, { zone: 100 })}
                >
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-bold text-ink">多病种对比</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <p className="text-[11px] text-ink-faint">已选 {compareList.length} 个 · 最多 {MAX_COMPARE} 个</p>
                      <button
                        type="button"
                        aria-pressed={compareDiffOnly}
                        onClick={() => { haptic(); setCompareDiffOnly((v) => !v); }}
                        className={cn(
                          'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[10.5px] font-semibold transition-colors active:scale-95',
                          compareDiffOnly
                            ? 'border-primary/40 bg-primary-soft text-primary'
                            : 'border-border bg-card text-ink-soft',
                        )}
                      >
                        {compareDiffOnly && <Check className="size-3" />} 只看差异
                      </button>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void shareWithToast(compareText(compareList), '多病种核保对比')}
                      className="cta-grad inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11.5px] font-semibold active:scale-95"
                    >
                      <IcWechat size={13} /> 分享
                    </button>
                    <button
                      type="button"
                      aria-label="关闭对比"
                      onClick={() => setCompareOpen(false)}
                      className="grid size-8 place-items-center rounded-full bg-muted text-ink-soft active:scale-90"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>
                {/* 表格所在层同时承担横竖滚动：首列横向吸左、表头纵向吸顶；用外边距留白，不额外包一层裁剪容器 */}
                <div className="compare-scroll mx-4 mb-3 mt-3 min-h-0 flex-1 overflow-auto overscroll-contain rounded-[18px] border border-border">
                  <table className="w-full border-separate border-spacing-0 text-left" style={{ minWidth: 120 + compareList.length * 168 }}>
                      <thead className="sticky top-0 z-20">
                        <tr>
                          <th className="sticky left-0 z-30 w-[64px] min-w-[64px] border-b border-r border-border bg-muted px-2 py-2.5 text-[11px] font-bold text-ink-faint">项目</th>
                          {compareProfiles.map(({ d, p }) => (
                            <th key={d.id} className="min-w-[168px] border-b border-r border-border bg-muted px-3 py-2.5 align-top last:border-r-0">
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <p className="text-[13px] font-bold leading-snug text-ink">{d.name}</p>
                                  <p className="mt-0.5 text-[10px] font-medium text-ink-faint">
                                    {p.source === 'disease' ? '病种意见' : p.familyLabel}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`移出对比 ${d.name}`}
                                  onClick={() => toggleCompare(d)}
                                  className="grid size-5 shrink-0 place-items-center rounded-full bg-card text-ink-faint active:scale-90"
                                >
                                  <X className="size-3" />
                                </button>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(!compareDiffOnly || focusHasDiff) && (
                          <tr>
                            <td className="sticky left-0 z-10 border-b border-r border-border bg-card px-2 py-2.5 align-top text-[11px] font-bold text-ink-soft">核保关注</td>
                            {compareProfiles.map(({ d, p }) => (
                              <td key={d.id} className="border-b border-r border-border px-3 py-2.5 align-top text-[11.5px] leading-relaxed text-ink-soft last:border-r-0">
                                {p.focus.join('、') || '—'}
                              </td>
                            ))}
                          </tr>
                        )}
                        {compareProducts
                          .filter((prod) => !compareDiffOnly || diffProducts.includes(prod))
                          .map((prod) => (
                            <tr key={prod}>
                              <td className="sticky left-0 z-10 border-b border-r border-border bg-card px-2 py-2.5 align-top text-[11px] font-bold text-ink-soft">{prod}</td>
                              {compareProfiles.map(({ d, p }) => {
                                const v = p.verdicts.find((x) => x.product === prod);
                                return (
                                  <td key={d.id} className="border-b border-r border-border px-3 py-2.5 align-top last:border-r-0">
                                    {v ? (
                                      <>
                                        <ConclusionBadge conclusion={v.tier} className="origin-left scale-90" />
                                        {v.rate && <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none text-ink-soft">{v.rate}</span>}
                                        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">{v.reason}</p>
                                      </>
                                    ) : (
                                      <span className="text-[11px] text-ink-faint">—</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        {(!compareDiffOnly || docsHasDiff) && (
                          <tr>
                            <td className="sticky left-0 z-10 border-b border-r border-border bg-card px-2 py-2.5 align-top text-[11px] font-bold text-ink-soft">需要资料</td>
                            {compareProfiles.map(({ d, p }) => (
                              <td key={d.id} className="border-b border-r border-border px-3 py-2.5 align-top text-[11px] leading-relaxed text-ink-soft last:border-r-0">
                                {p.docs.join(' · ') || '—'}
                              </td>
                            ))}
                          </tr>
                        )}
                        {compareDiffOnly && !hasCompareDiff && (
                          <tr>
                            <td colSpan={compareProfiles.length + 1} className="bg-card px-3 py-9 text-center text-[12px] leading-relaxed text-ink-faint">
                              所选病种各险种核保口径一致，暂无差异项
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                </div>
                <div className="shrink-0 border-t border-border/70 bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5">
                  <p className="text-[11px] leading-relaxed text-ink-faint">
                    对比口径整理自核保知识库，仅供展业沟通参考；正式结论以保险公司审核为准。点卡片上的「对比」可继续增减病种。
                  </p>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
          document.body,
        )}

        {askTarget && (
          <div className="ask-fab ask-fab--raised">
            <button
              type="button"
              className="ask-fab-pill"
              aria-label={`问小保 · ${askTarget}`}
              onClick={() => {
                haptic();
                navigate(`/ai-chat?q=${encodeURIComponent(`${askTarget} 投保时核保怎么判？`)}`);
              }}
            >
              <span className="flex size-[30px] items-center justify-center overflow-hidden rounded-full bg-primary-soft">
                <Mascot size={30} small still />
              </span>
              <span className="ask-fab-label">问小保 · {askTarget}</span>
            </button>
          </div>
        )}
      </div>
    </MorphTipGroup>
  );
}