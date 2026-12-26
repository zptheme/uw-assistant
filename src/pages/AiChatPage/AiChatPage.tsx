// AI 核保问答（方向 A · 对话模式）：渐变头 + 气泡对话 + 输入框。
// 流式输出、可随时停止；报告支持图片 / 文字版 PDF / 扫描版 PDF（最多 6 页/份）；
// 分析卡可一键转案例草稿或设复查提醒；对话历史仅保存在本机（附件图片不保存），可回看 / 删除 / 切换。
// EXPORTS: default AiChatPage
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useOverlayBack } from '@/lib/overlayStack';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';
import {
  BellPlus,
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  History,
  ImagePlus,
  Maximize2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppBar, Mascot } from '@/components/app';
import { IcWechat } from '@/components/icons';
import { AIChatComposer, AIThinkingLoader, PromptLibrary, type PromptGroup } from '@/components/motion';
import {
  askAi,
  listAiModels,
  loadChatHistory,
  newChatMessage,
  removeChatConversation,
  saveChatConversation,
  type ChatConversation,
  type ChatMessage,
  type ReportAnalysis,
} from '@/services/aiChat';
import { useAppStore, EMPTY_CASE_FORM, type CaseForm } from '@/stores/app-store';
import { can } from '@/lib/auth';
import { searchUwDiseases } from '@/db/repositories';
import type { UwConclusion } from '@/data/types';
import { copyWithToast } from '@/lib/clipboard';
import { shareWithToast } from '@/lib/share';
import { haptic } from '@/lib/haptics';
import { EASE_OUT } from '@/lib/motion';
import { readPref, writePref } from '@/lib/prefs';
import { MAX_REPORT_IMAGES, readReportFileInfo, type ReportImage } from '@/lib/reportImage';
import { cn } from '@/lib/utils';

/** 提问提示库：按展业场景分组，点按即发 */
const PROMPT_GROUPS: PromptGroup[] = [
  {
    value: 'disease',
    label: '疾病核保',
    prompts: [
      '甲状腺结节 3 级投保重疾险，核保通常怎么判？',
      '2 型糖尿病买医疗险，通常除外哪些责任？',
      '高血压服药控制稳定，寿险和重疾险分别怎么看？',
      '乙肝小三阳肝功能正常，重疾险一般怎么核？',
      '乳腺结节 BI-RADS 3 级投保要注意什么？',
      '肺结节随访 2 年无变化，重疾险还能标体吗？',
    ],
  },
  {
    value: 'disclosure',
    label: '告知合规',
    prompts: [
      '体检异常但没确诊，投保时需要告知吗？',
      '客户忘记告知既往住院史，应该怎么处理？',
      '健康告知里的「是否曾患有」怎么和客户解释？',
      '医保卡外借帮家人买过药，投保时要不要告知？',
    ],
  },
  {
    value: 'explain',
    label: '结论解释',
    prompts: [
      '什么是「加费承保」和「除外承保」，怎么和客户解释？',
      '「延期承保」和「拒保」有什么区别？',
      '评估结果里的「建议人工」是什么意思？',
      '同一种病，为什么各家保险公司的核保结论不一样？',
    ],
  },
  {
    value: 'script',
    label: '客户沟通',
    prompts: [
      '帮我写一段甲状腺结节的核保沟通话术',
      '客户不接受除外承保，怎么沟通更合适？',
      '怎么向客户解释「如实告知」的重要性？',
      '客户问「买了保险就一定赔吗」，该怎么回应？',
    ],
  },
];

const DEFAULT_REPORT_QUESTION = '请帮我分析这份病历/检查报告，给出疾病核保参考。';

/** 核保结论配色：标体 / 加费 / 除外 / 延期 / 拒保 / 补充资料 */
function verdictTone(result: string): { bg: string; text: string; dot: string } {
  if (/标体|标准|正常|通过/.test(result)) return { bg: 'bg-emerald-500/10', text: 'text-emerald-700', dot: 'bg-emerald-500' };
  if (/加费|加收|上浮/.test(result)) return { bg: 'bg-amber-500/12', text: 'text-amber-700', dot: 'bg-amber-500' };
  if (/除外|特约/.test(result)) return { bg: 'bg-orange-500/12', text: 'text-orange-700', dot: 'bg-orange-500' };
  if (/延期|待查|复查/.test(result)) return { bg: 'bg-sky-500/10', text: 'text-sky-700', dot: 'bg-sky-500' };
  if (/拒保|不建议|无法承保/.test(result)) return { bg: 'bg-rose-500/10', text: 'text-rose-700', dot: 'bg-rose-500' };
  return { bg: 'bg-slate-500/10', text: 'text-slate-600', dot: 'bg-slate-400' };
}

/** 把结构化核保分析卡拼成可分享的纯文本 */
function buildAnalysisText(a: ReportAnalysis): string {
  const lines: string[] = [`【${a.title}】`];
  if (a.findings.length) {
    lines.push('', '关键发现：');
    a.findings.forEach((f, i) => lines.push(`${i + 1}. ${f.name}${f.detail ? `：${f.detail}` : ''}`));
  }
  if (a.conclusions.length) {
    lines.push('', '核保参考：');
    a.conclusions.forEach((c) => lines.push(`· ${c.insurance}：${c.result}${c.note ? `（${c.note}）` : ''}`));
  }
  if (a.materials.length) {
    lines.push('', '需补充资料：');
    a.materials.forEach((m) => lines.push(`· ${m}`));
  }
  lines.push('', '以上为 AI 依据报告整理的参考意见，不构成核保承诺，正式结论以保险公司为准。');
  return lines.join('\n');
}

const PRODUCT_ALIAS: Record<string, string> = {
  寿险: '寿险',
  重疾险: '重疾险',
  医疗险: '医疗险',
  意外险: '意外险',
  防癌险: '重疾险',
  年金险: '年金险',
};

/** 把分析卡整理成案例草稿字段 */
function buildCaseDraft(a: ReportAnalysis): { disease: string; product: string; notes: string } {
  const disease = (a.findings[0]?.name ?? '').trim() || '待明确诊断';
  const product = PRODUCT_ALIAS[(a.conclusions[0]?.insurance ?? '').trim()] ?? '';
  const lines = ['AI 报告分析（待人工核对）：'];
  if (a.findings.length) {
    lines.push(`关键发现：${a.findings.map((f) => `${f.name}${f.detail ? `（${f.detail}）` : ''}`).join('；')}`);
  }
  if (a.conclusions.length) {
    lines.push(`核保参考：${a.conclusions.map((c) => `${c.insurance}${c.result}${c.note ? `（${c.note}）` : ''}`).join('；')}`);
  }
  if (a.materials.length) lines.push(`需补充资料：${a.materials.join('、')}`);
  return { disease, product, notes: lines.join('\n').slice(0, 600) };
}

/** 从分析卡推断复查提醒用的结论类型 */
function analysisConclusion(a: ReportAnalysis): UwConclusion {
  const text = a.conclusions.map((c) => `${c.insurance}${c.result}`).join(' ');
  if (/拒保/.test(text)) return 'declined';
  if (/延期/.test(text)) return 'deferred';
  if (/除外/.test(text)) return 'excluded';
  if (/加费/.test(text)) return 'rated';
  return 'manual';
}

/** 本地日期 +N 天（YYYY-MM-DD） */
function localDateAfter(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtChatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return sameDay ? `今天 ${hm}` : `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

function AnalysisCard({
  analysis,
  onShare,
  onToCase,
  onReminder,
}: {
  analysis: ReportAnalysis;
  onShare: () => void;
  onToCase?: () => void;
  onReminder?: () => void;
}) {
  return (
    <div className="mb-2.5 overflow-hidden rounded-[16px] border border-border bg-background/70">
      <div className="flex items-center gap-2 border-b border-border/70 bg-primary-soft/60 px-3 py-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
          <ShieldCheck className="size-3.5" strokeWidth={2.3} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold text-ink">{analysis.title}</span>
        <button
          type="button"
          onClick={onShare}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-[image:var(--primary-grad)] px-2.5 text-[10.5px] font-bold text-primary-foreground active:scale-95"
        >
          <IcWechat size={11} /> 分享微信
        </button>
      </div>

      {analysis.findings.length > 0 && (
        <div className="px-3 pt-2.5">
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">关键发现</p>
          <ul className="mt-1.5 space-y-1.5">
            {analysis.findings.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex gap-2 text-[12px] leading-relaxed">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary/70" />
                <span className="min-w-0">
                  <span className="font-semibold text-ink">{f.name}</span>
                  {f.detail && <span className="text-ink-soft">：{f.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.conclusions.length > 0 && (
        <div className="px-3 pb-2.5 pt-2.5">
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">核保参考</p>
          <div className="mt-1.5 space-y-1.5">
            {analysis.conclusions.map((c, i) => {
              const tone = verdictTone(c.result);
              return (
                <div key={`${c.insurance}-${i}`} className="flex items-start gap-2 rounded-[11px] border border-border/70 bg-card px-2.5 py-1.5">
                  <span className="mt-0.5 w-[46px] shrink-0 text-[11.5px] font-semibold text-ink-soft">{c.insurance}</span>
                  <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-bold', tone.bg, tone.text)}>
                    <span className={cn('size-1.5 rounded-full', tone.dot)} />
                    {c.result}
                  </span>
                  {c.note && <span className="min-w-0 flex-1 text-[11px] leading-snug text-ink-faint">{c.note}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {analysis.materials.length > 0 && (
        <div className="border-t border-border/70 px-3 py-2">
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-ink-faint">需补充资料</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {analysis.materials.map((m, i) => (
              <span key={`${m}-${i}`} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-ink-soft">{m}</span>
            ))}
          </div>
        </div>
      )}
      {(onToCase || onReminder) && (
        <div className="flex gap-1.5 border-t border-border/70 px-3 py-2">
          {onToCase && (
            <button
              type="button"
              onClick={onToCase}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-muted text-[11.5px] font-semibold text-ink-soft active:scale-[0.97]"
            >
              <FilePlus2 className="size-3.5" /> 转案例草稿
            </button>
          )}
          {onReminder && (
            <button
              type="button"
              onClick={onReminder}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-primary-soft text-[11.5px] font-bold text-primary active:scale-[0.97]"
            >
              <BellPlus className="size-3.5" /> 设复查提醒
            </button>
          )}
        </div>
      )}
      <p className="border-t border-border/70 px-3 py-1.5 text-[10px] leading-snug text-ink-faint">
        仅供参考，不构成核保承诺；正式结论以保险公司核保为准。
      </p>
    </div>
  );
}

export default function AiChatPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const role = useAppStore((s) => s.role);
  const canEdit = can(role, 'edit');
  const saveCase = useAppStore((s) => s.saveCase);
  const saveFollowup = useAppStore((s) => s.saveFollowup);
  // 已配置的模型列表（设置页可存多条）；输入框上方可随时切换，选择记在本机偏好里
  const models = listAiModels();
  const configured = models.length > 0;
  const [modelId, setModelId] = useState<string>(() => readPref<string>('chat.modelId.v1', ''));
  const selectedModelId = models.some((m) => m.id === modelId)
    ? modelId
    : (models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? '');
  const selectedModel = useMemo(() => models.find((m) => m.id === selectedModelId), [models, selectedModelId]);
  const visionReady = !!selectedModel?.vision;
  const visionAlt = useMemo(() => models.find((m) => m.vision), [models]);
  const pickModel = (id: string) => {
    haptic();
    setModelId(id);
    writePref('chat.modelId.v1', id);
  };
  const autoQ = (params.get('q') ?? '').trim();
  const autoSent = useRef(false);
  const [input, setInput] = useState(() => (autoQ && !configured ? autoQ : ''));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [history, setHistory] = useState<ChatConversation[]>(() => loadChatHistory());
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [readingReport, setReadingReport] = useState(false);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  // 待发送的报告图片 / 文字版 PDF（仅内存，发送后随消息展示，不写数据库）
  const [pendingImages, setPendingImages] = useState<ReportImage[]>([]);
  const [readingImages, setReadingImages] = useState(false);
  // 大图预览（待发送缩略图 / 已发送的报告图都可放大查看）
  const [preview, setPreview] = useState<{ list: ReportImage[]; index: number } | null>(null);
  const historyDragControls = useDragControls();
  const historyPanelRef = useRef<HTMLDivElement>(null);
  useOverlayBack(!!preview, () => setPreview(null));
  useOverlayBack(historyOpen, () => setHistoryOpen(false));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamRef = useRef('');
  const runIdRef = useRef(0);
  const needsVision = pendingImages.some((i) => !i.text || !i.text.trim());
  const attachmentsReady = pendingImages.length > 0 && (!needsVision || visionReady);

  const scrollToBottom = useCallback((instant = false) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: instant ? 'auto' : 'smooth' });
    });
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const pin = () => scrollToBottom(true);
    vv.addEventListener('resize', pin);
    return () => vv.removeEventListener('resize', pin);
  }, [scrollToBottom]);

  useEffect(() => {
    if (sending && streamingText) scrollToBottom(true);
  }, [streamingText, sending, scrollToBottom]);

  // 输入框随内容自增高时，消息区同步保持贴底（避免最新消息被增高的输入框遮住）
  useEffect(() => {
    if (messages.length > 0) scrollToBottom(true);
  }, [input, messages.length, scrollToBottom]);

  useEffect(() => () => {
    abortRef.current?.abort();
    document.documentElement.classList.remove('kb-focus');
  }, []);

  /** 点消息区即收起键盘（除安卓返回键之外的第二个出口，与微信一致） */
  const closeKeyboard = useCallback(() => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.blur();
  }, []);

  const openPicker = useCallback(() => {
    if (pendingImages.length >= MAX_REPORT_IMAGES) {
      toast(`最多上传 ${MAX_REPORT_IMAGES} 页/份报告`);
      return;
    }
    haptic();
    fileInputRef.current?.click();
  }, [pendingImages.length]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remain = MAX_REPORT_IMAGES - pendingImages.length;
    if (remain <= 0) {
      toast(`最多上传 ${MAX_REPORT_IMAGES} 页/份报告`);
      return;
    }
    const picked = Array.from(files);
    setReadingImages(true);
    let added = 0;
    let truncatedPdf = false;
    const addedItems: ReportImage[] = [];
    try {
      for (const file of picked) {
        if (added >= remain) break;
        try {
          const info = await readReportFileInfo(file, remain - added);
          if (info.truncated) truncatedPdf = true;
          added += info.images.length;
          addedItems.push(...info.images);
          setPendingImages((prev) => [...prev, ...info.images].slice(0, MAX_REPORT_IMAGES));
        } catch (e) {
          toast.error(e instanceof Error ? e.message : '报告处理失败，请重试');
        }
      }
      const addedPicturePages = addedItems.filter((i) => !i.text).length;
      if (addedPicturePages > 0 && !visionReady) {
        toast.error('已添加图片页，但当前模型不支持识图；可切换视觉模型，或改用文字版 PDF', {
          id: 'ai-need-vision',
          duration: 5000,
          action: visionAlt ? { label: '切换模型', onClick: () => pickModel(visionAlt.id) } : { label: '去设置', onClick: () => navigate('/settings') },
        });
      } else if (picked.length > remain || truncatedPdf) {
        toast(`最多保留 ${MAX_REPORT_IMAGES} 页/份，PDF 只取了前几页`);
      }
      haptic(8);
    } finally {
      setReadingImages(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [pendingImages.length, visionReady, visionAlt, navigate]);

  const removeImage = useCallback((id: string) => {
    haptic();
    setPendingImages((prev) => prev.filter((img) => img.id !== id));
  }, []);

  /** 调整待发送报告的先后顺序（视觉模型按顺序读页） */
  const moveImage = useCallback((id: string, dir: -1 | 1) => {
    haptic();
    setPendingImages((prev) => {
      const idx = prev.findIndex((img) => img.id === id);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[next]] = [copy[next], copy[idx]];
      return copy;
    });
  }, []);

  /** 把一个会话写入本机历史（同 id 覆盖并置顶；图片不落库） */
  const commitConversation = useCallback((convId: string | null, msgs: ChatMessage[]) => {
    if (!msgs.some((m) => m.role === 'assistant')) return;
    const firstUser = msgs.find((m) => m.role === 'user');
    const fallback = msgs.find((m) => m.analysis)?.analysis?.title ?? '新对话';
    const title = (firstUser?.content || fallback).replace(/\s+/g, ' ').trim().slice(0, 26) || '新对话';
    const id = convId ?? `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const next = saveChatConversation({ id, title, updatedAt: Date.now(), messages: msgs });
    setHistory(next);
    setActiveConvId(id);
  }, []);

  const send = useCallback(async (text?: string) => {
    const typed = (text ?? input).trim();
    const imgs = pendingImages;
    if (sending || (!typed && imgs.length === 0)) return;
    if (!configured) {
      toast.error('尚未配置 AI 模型，请先到设置添加', {
        id: 'ai-unconfigured',
        duration: 5000,
        action: { label: '去设置', onClick: () => navigate('/settings') },
      });
      return;
    }
    const requiresVision = imgs.some((i) => !i.text || !i.text.trim());
    if (imgs.length > 0 && requiresVision && !visionReady) {
      toast.error('当前模型不支持图片识别，请先切换支持视觉的模型（文字版 PDF 可直接分析）', {
        id: 'ai-need-vision',
        duration: 5000,
        action: visionAlt ? { label: '切换模型', onClick: () => pickModel(visionAlt.id) } : { label: '去设置', onClick: () => navigate('/settings') },
      });
      return;
    }
    haptic();
    const question = typed || DEFAULT_REPORT_QUESTION;
    const userMsg = newChatMessage('user', question, imgs);
    const baseHistory = messages;
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    streamRef.current = '';
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setPendingImages([]);
    setReadingReport(imgs.length > 0);
    setSending(true);
    setStreamingText('');
    scrollToBottom();
    try {
      const reply = await askAi(baseHistory, question, selectedModelId, imgs, {
        signal: controller.signal,
        onDelta: (full) => {
          streamRef.current = full;
          setStreamingText(full);
        },
      });
      if (runId !== runIdRef.current) return;
      const next = [...baseHistory, userMsg, reply];
      setMessages((prev) => [...prev, reply]);
      commitConversation(activeConvId, next);
      haptic(8);
    } catch (e) {
      if (runId !== runIdRef.current) return;
      const reason = e instanceof Error ? e.message : String(e);
      const partial = streamRef.current.trim();
      if (controller.signal.aborted) {
        if (partial) {
          const stopped = newChatMessage('assistant', partial, undefined, undefined, true);
          const next = [...baseHistory, userMsg, stopped];
          setMessages((prev) => [...prev, stopped]);
          commitConversation(activeConvId, next);
        } else {
          toast('已停止生成');
        }
        return;
      }
      const errText = partial
        ? `${partial}\n\n⚠️ 生成中断：${reason}`
        : `⚠️ 调用失败：${reason}\n\n请检查设置中的模型配置与网络后重试。`;
      setMessages((prev) => [...prev, newChatMessage('assistant', errText)]);
      toast.error(imgs.length && /4\d\d|image|vision|图片|模态/i.test(reason) ? '模型调用失败，或当前模型不支持图片识别' : '模型调用失败，请检查配置');
    } finally {
      if (runId === runIdRef.current) {
        setSending(false);
        setReadingReport(false);
        setStreamingText(null);
        abortRef.current = null;
        scrollToBottom();
      }
    }
  }, [input, sending, configured, messages, pendingImages, scrollToBottom, selectedModelId, navigate, visionReady, visionAlt, activeConvId, commitConversation]);

  useEffect(() => {
    if (!autoQ || !configured || autoSent.current) return;
    autoSent.current = true;
    void send(autoQ);
  }, [autoQ, configured, send]);

  /** 停止生成：保留已输出内容，触发 askAi 返回 stopped 消息 */
  const stopGeneration = useCallback(() => {
    if (!abortRef.current) return;
    haptic();
    abortRef.current.abort();
  }, []);

  /** 新对话：中断生成并清空当前屏幕，历史记录仍保留 */
  const resetChat = useCallback(() => {
    haptic();
    runIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    streamRef.current = '';
    setMessages([]);
    setActiveConvId(null);
    setStreamingText(null);
    setInput('');
    setPendingImages([]);
    setReadingImages(false);
    setSending(false);
    setReadingReport(false);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);

  const openConversation = useCallback((conv: ChatConversation) => {
    haptic();
    if (sending) {
      runIdRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      streamRef.current = '';
      setSending(false);
      setReadingReport(false);
      setStreamingText(null);
    }
    setMessages(conv.messages);
    setActiveConvId(conv.id);
    setHistoryOpen(false);
    setInput('');
    setPendingImages([]);
    setPreview(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [sending]);

  const deleteConversation = useCallback((id: string) => {
    haptic();
    const next = removeChatConversation(id);
    setHistory(next);
    if (activeConvId === id) setActiveConvId(null);
    toast.success('已删除该对话');
  }, [activeConvId]);

  /** 分析卡 → 案例草稿（带到新建案例页预填，由用户补全投保人 / 保额后保存） */
  const toCaseDraft = useCallback((a: ReportAnalysis) => {
    haptic();
    if (!canEdit) { toast.error('当前角色为只读，不能新建案例'); return; }
    const d = buildCaseDraft(a);
    const qs = new URLSearchParams();
    if (d.disease) qs.set('disease', d.disease);
    if (d.product) qs.set('product', d.product);
    if (d.notes) qs.set('notes', d.notes);
    navigate(`/cases/new?${qs.toString()}`);
  }, [canEdit, navigate]);

  /** 分析卡 → 一键建草稿案例并设 90 天后复查提醒，直达案例详情 */
  const remindFromAnalysis = useCallback((a: ReportAnalysis) => {
    haptic();
    if (!canEdit) { toast.error('当前角色为只读，不能设复查提醒'); return; }
    try {
      const d = buildCaseDraft(a);
      const matched = d.disease ? searchUwDiseases(d.disease, 1)[0] : undefined;
      const form: CaseForm = {
        ...EMPTY_CASE_FORM,
        applicant_name: '待补充',
        disease_name: d.disease,
        disease_category: matched?.category ?? '',
        apply_product: d.product || '其他险种',
        notes: d.notes,
      };
      const row = saveCase(form);
      const due = localDateAfter(90);
      saveFollowup(row.id, '', analysisConclusion(a), due, 'AI 报告分析：补充资料后复查');
      toast.success(`已建待补充案例，并设 ${due} 复查提醒`);
      navigate(`/cases/${row.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? `创建失败：${e.message}` : '创建失败，请稍后重试');
    }
  }, [canEdit, saveCase, saveFollowup, navigate]);

  const shareOf = (m: ChatMessage) => (m.analysis ? buildAnalysisText(m.analysis) : m.content);

  return (
    <>
      <div className="chat-screen flex h-full min-h-0 flex-col overflow-hidden">
        <AppBar
          title="问小保"
          action={history.length > 0 ? (
            <button
              type="button"
              onClick={() => { haptic(); setHistoryOpen(true); }}
              aria-label="对话历史"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11.5px] font-semibold text-ink-soft shadow-[var(--shadow-card)] active:scale-[0.96]"
            >
              <History className="size-3.5" /> 历史{history.length > 0 ? ` ${history.length}` : ''}
            </button>
          ) : undefined}
        />

        <div
          ref={scrollRef}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3"
          onPointerDown={closeKeyboard}
        >
          {messages.length === 0 ? (
            <div className="flex flex-col gap-3.5 pt-2">
              <div className="relative overflow-hidden rounded-[28px] border border-border bg-card px-5 pb-5 pt-5 shadow-[var(--shadow-card)]">
                <div className="dot-grid absolute -right-3 -top-3 size-[120px] rounded-[34px] opacity-70" aria-hidden />
                <div className="relative flex items-center gap-3.5">
                  <span className="flex size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft">
                    <Mascot size={68} />
                  </span>
                  <div className="min-w-0">
                    <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-ink">
                      我是<span className="text-grad">小保</span>
                    </h1>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">
                      疾病核保、告知要点、结论解读都能问；也可以上传病历、检查报告（图片或 PDF）让我帮你看。
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={openPicker}
                className="flex w-full items-center gap-3 rounded-[22px] border border-dashed border-primary/35 bg-card/80 px-3.5 py-3 text-left shadow-[var(--shadow-card)] transition-transform active:scale-[0.99]"
              >
                <span className="tile-ico is-sm is-grad">
                  <ImagePlus className="size-[19px]" strokeWidth={2.2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-bold text-ink">上传病历 / 检查报告</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-soft">
                    拍照、选图或 PDF，最多 {MAX_REPORT_IMAGES} 页；文字版 PDF 可直接解析
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary">
                  {visionReady ? '添加' : '可传文字 PDF'}
                </span>
              </button>

              <PromptLibrary groups={PROMPT_GROUPS} onPick={(s) => void send(s)} />
              <p className="text-center text-[0.6875rem] leading-relaxed text-ink-faint">
                AI 回答仅供展业沟通参考，不构成核保承诺；报告附件仅随本次提问发送，图片不保存到本机，文字对话历史仅存本机。
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-ink-faint">本次对话</span>
                <button
                  type="button"
                  onClick={resetChat}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-3 text-[12px] font-medium text-ink-soft shadow-[var(--shadow-card)] transition-transform active:scale-95"
                >
                  <RotateCcw className="size-3" /> 新对话
                </button>
              </div>
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.26, ease: EASE_OUT }}
                    className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
                  >
                    <div className={`min-w-0 ${m.role === 'user' ? (m.images?.length ? 'max-w-[86%]' : 'max-w-[86%]') : 'max-w-[94%]'}`}>
                      <div
                        className={
                          m.role === 'user'
                            ? 'whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-[image:var(--primary-grad)] px-3.5 py-2.5 text-[13px] leading-relaxed text-primary-foreground shadow-[0_6px_16px_hsl(234_100%_68%/0.24)]'
                            : 'whitespace-pre-wrap break-words rounded-[20px] rounded-bl-md border border-border bg-card px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft shadow-[var(--shadow-card)]'
                        }
                      >
                        {m.images && m.images.length > 0 && (
                          <div className={cn('grid gap-1.5', m.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1', m.content && 'mb-2')}>
                            {m.images.map((img, idx) => (
                              <button
                                key={img.id}
                                type="button"
                                onClick={() => { haptic(); setPreview({ list: m.images ?? [], index: idx }); }}
                                className={cn(
                                  'relative block overflow-hidden rounded-[12px] border border-white/35 text-left',
                                  img.text ? 'bg-white/15 px-2.5 py-2' : 'bg-white/10',
                                )}
                                aria-label={`查看 ${img.name}`}
                              >
                                {img.text ? (
                                  <span className="flex items-center gap-1.5 text-white">
                                    <FileText className="size-4 shrink-0" />
                                    <span className="min-w-0">
                                      <span className="block truncate text-[11px] font-semibold">{img.name}</span>
                                      <span className="block text-[9.5px] text-white/75">已提取文字 · 点击查看</span>
                                    </span>
                                  </span>
                                ) : (
                                  <>
                                    <img
                                      src={img.dataUrl}
                                      alt={img.name}
                                      className={cn('w-full object-cover', m.images && m.images.length > 1 ? 'h-[112px]' : 'max-h-[220px]')}
                                    />
                                    <span className="absolute bottom-1 right-1 grid size-5 place-items-center rounded-full bg-black/50 text-white">
                                      <Maximize2 className="size-2.5" />
                                    </span>
                                  </>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                        {!!m.attachmentCount && !m.images?.length && (
                          <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-ink-faint">
                            <FileText className="size-3" /> 原消息含 {m.attachmentCount} 个报告附件（不保存）
                          </span>
                        )}
                        {m.analysis && (
                          <AnalysisCard
                            analysis={m.analysis}
                            onShare={() => void shareWithToast(buildAnalysisText(m.analysis!), m.analysis!.title, '已复制，可粘贴到微信')}
                            onToCase={() => toCaseDraft(m.analysis!)}
                            onReminder={() => remindFromAnalysis(m.analysis!)}
                          />
                        )}
                        {m.content}
                        {m.stopped && (
                          <span className="mt-1.5 block text-[10px] font-medium text-ink-faint">已停止生成</span>
                        )}
                      </div>
                      {m.role === 'assistant' && (
                        <div className="mt-1 flex gap-1">
                          <button
                            type="button"
                            onClick={() => void copyWithToast(shareOf(m), '回复已复制')}
                            className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[0.75rem] text-ink-faint transition-colors hover:bg-muted hover:text-ink"
                          >
                            <Copy className="size-3" /> 复制
                          </button>
                          <button
                            type="button"
                            onClick={() => void shareWithToast(shareOf(m), m.analysis?.title ?? 'AI 核保问答', '已复制，可粘贴到微信')}
                            className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[0.75rem] text-ink-faint transition-colors hover:bg-muted hover:text-ink"
                          >
                            <IcWechat size={13} /> 分享微信
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {sending && streamingText ? (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-start">
                  <div className="max-w-[94%] whitespace-pre-wrap break-words rounded-[20px] rounded-bl-md border border-border bg-card px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft shadow-[var(--shadow-card)]">
                    {streamingText}
                    <span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-pulse rounded bg-primary/80" aria-hidden />
                  </div>
                </motion.div>
              ) : sending ? (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2">
                  <span className="rounded-[20px] rounded-bl-md border border-border bg-card px-3 py-2 text-primary">
                    <AIThinkingLoader variant="nodes" />
                  </span>
                  <span className="text-[0.8125rem] text-ink-faint">
                    {readingReport ? '小保正在阅读报告并分析…' : '小保正在思考…'}
                  </span>
                </motion.div>
              ) : null}
            </div>
          )}
        </div>

        <div className="chat-input shrink-0 border-t border-border/50 bg-card/80 px-4 pt-2.5 backdrop-blur-xl">
          {pendingImages.length > 0 && (
            <div className="mb-2 flex items-end gap-2">
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
                {pendingImages.map((img, idx) => (
                  <div
                    key={img.id}
                    className="relative size-[64px] shrink-0 overflow-hidden rounded-[14px] border border-border bg-muted shadow-[var(--shadow-card)]"
                  >
                    <button
                      type="button"
                      onClick={() => { haptic(); setPreview({ list: pendingImages, index: idx }); }}
                      className="block size-full"
                      aria-label={`查看第 ${idx + 1} 张：${img.name}`}
                    >
                      {img.text ? (
                        <span className="flex size-full flex-col items-center justify-center gap-0.5 bg-primary-soft px-1 text-center text-primary">
                          <FileText className="size-5" strokeWidth={2.1} />
                          <span className="line-clamp-2 text-[9px] font-bold leading-tight">文字版</span>
                        </span>
                      ) : (
                        <img src={img.dataUrl} alt={img.name} className="size-full object-cover" />
                      )}
                    </button>
                    <span className="pointer-events-none absolute left-1 top-1 rounded-full bg-black/55 px-1.5 text-[9px] font-bold leading-4 text-white">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      aria-label="移除这张图片"
                      onClick={() => removeImage(img.id)}
                      className="absolute right-0.5 top-0.5 grid size-5 place-items-center rounded-full bg-black/55 text-white active:scale-90"
                    >
                      <X className="size-3" strokeWidth={2.6} />
                    </button>
                    {pendingImages.length > 1 && (
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/45">
                        <button
                          type="button"
                          aria-label="前移一位"
                          disabled={idx === 0}
                          onClick={() => moveImage(img.id, -1)}
                          className="grid h-5 w-1/2 place-items-center text-white disabled:opacity-25"
                        >
                          <ChevronLeft className="size-3" strokeWidth={2.8} />
                        </button>
                        <button
                          type="button"
                          aria-label="后移一位"
                          disabled={idx === pendingImages.length - 1}
                          onClick={() => moveImage(img.id, 1)}
                          className="grid h-5 w-1/2 place-items-center text-white disabled:opacity-25"
                        >
                          <ChevronRight className="size-3" strokeWidth={2.8} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <span className="shrink-0 text-right text-[10px] leading-relaxed text-ink-faint">
                已选 {pendingImages.length}/{MAX_REPORT_IMAGES}
                <br />
                {needsVision && !visionReady
                  ? <span className="font-semibold text-rose-500">含图片，当前模型不支持识图</span>
                  : pendingImages.some((i) => i.text) && !needsVision
                    ? '文字版 PDF 可直接发送'
                    : '可左右调序 · 点图放大'}
              </span>
            </div>
          )}
          {models.length > 0 && (
            <div className="chat-model-row no-scrollbar -mx-1 mb-2 flex items-center gap-1.5 overflow-x-auto px-1">
              <span className="shrink-0 text-[0.6875rem] text-ink-faint">模型</span>
              {models.map((m) => {
                const on = m.id === selectedModelId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={on}
                    title={m.vision ? '支持图片 / 报告识别' : '仅支持文字问答'}
                    onClick={() => pickModel(m.id)}
                    className={cn(
                      'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-3 text-[11.5px] font-semibold transition-colors active:scale-[0.96]',
                      on
                        ? 'border-transparent bg-[image:var(--primary-grad)] text-primary-foreground shadow-[0_4px_12px_hsl(234_100%_68%/0.28)]'
                        : 'border-card-border bg-card text-ink-soft',
                    )}
                  >
                    {m.label}
                    {m.vision && <span className={cn('text-[9px] leading-none', on ? 'text-white/85' : 'text-primary')}>识图</span>}
                  </button>
                );
              })}
            </div>
          )}
          <AIChatComposer
            value={input}
            onChange={setInput}
            onSend={() => void send()}
            onStop={stopGeneration}
            sending={sending}
            canSendWithoutText={attachmentsReady}
            onAttach={openPicker}
            attaching={readingImages}
            placeholder={pendingImages.length ? '补充病情或直接发送…' : '问小保，或点左侧上传报告…'}
            onFocus={() => { document.documentElement.classList.add('kb-focus'); scrollToBottom(true); }}
            onBlur={() => document.documentElement.classList.remove('kb-focus')}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </div>
      </div>

      {/* 报告大图预览：点击缩略图放大，多页可左右切换（portal 到 body，盖住底栏） */}
      {createPortal(
      <AnimatePresence>
        {preview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] flex flex-col bg-black/92 backdrop-blur-sm"
            onClick={() => setPreview(null)}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+14px)] text-white" onClick={(e) => e.stopPropagation()}>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{preview.list[preview.index]?.name || '报告预览'}</p>
                <p className="text-[11px] text-white/60">
                  {preview.index + 1}/{preview.list.length} · {preview.list[preview.index]?.text ? '已提取文字，可上下滑动查看' : '双指或滚动可放大查看细节'}
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭预览"
                onClick={() => setPreview(null)}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-white/12 text-white active:scale-90"
              >
                <X className="size-4.5" />
              </button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto px-3 pb-[calc(env(safe-area-inset-bottom)+16px)]" onClick={(e) => e.stopPropagation()}>
              {/* 横向可滑动：列表长度 > 1 时用 scroll snap 翻页 */}
              <div
                className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-auto"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const idx = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
                  if (idx !== preview.index && idx >= 0 && idx < preview.list.length) setPreview((p) => (p ? { ...p, index: idx } : p));
                }}
              >
                {preview.list.map((img, i) => (
                  <div key={img.id} className="flex h-full w-full shrink-0 snap-center items-center justify-center p-2">
                    {img.text ? (
                      <div className="max-h-full w-full max-w-[600px] overflow-y-auto whitespace-pre-wrap rounded-[16px] bg-white p-4 text-left text-[12.5px] leading-relaxed text-slate-700 shadow-2xl">
                        {img.text}
                      </div>
                    ) : (
                      <img src={img.dataUrl} alt={img.name} className="max-h-full max-w-full rounded-[12px] bg-white object-contain shadow-2xl" />
                    )}
                    <span className="sr-only">{i + 1}</span>
                  </div>
                ))}
              </div>
              {preview.list.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="上一张"
                    disabled={preview.index <= 0}
                    onClick={() => setPreview((p) => (p && p.index > 0 ? { ...p, index: p.index - 1 } : p))}
                    className="absolute left-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur active:scale-90 disabled:opacity-25"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="下一张"
                    disabled={preview.index >= preview.list.length - 1}
                    onClick={() => setPreview((p) => (p && p.index < p.list.length - 1 ? { ...p, index: p.index + 1 } : p))}
                    className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur active:scale-90 disabled:opacity-25"
                  >
                    <ChevronRight className="size-5" />
                  </button>
                </>
              )}
            </div>
            {preview.list.length > 1 && (
              <div className="flex shrink-0 items-center justify-center gap-2 pb-[calc(env(safe-area-inset-bottom)+14px)]" onClick={(e) => e.stopPropagation()}>
                {preview.list.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`第 ${i + 1} 张`}
                    onClick={() => setPreview((p) => (p ? { ...p, index: i } : p))}
                    className={cn('h-1.5 rounded-full transition-all', i === preview.index ? 'w-5 bg-white' : 'w-1.5 bg-white/35')}
                  />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>,
        document.body,
      )}

      {/* 对话历史半屏：portal 到 body，盖住底栏；只保存文字与分析卡，不保存报告图片 */}
      {createPortal(
        <AnimatePresence>
          {historyOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[85] flex flex-col justify-end bg-black/45 backdrop-blur-[2px]"
              onClick={() => setHistoryOpen(false)}
            >
              <motion.div
                ref={historyPanelRef}
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
                drag="y"
                dragControls={historyDragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.35 }}
                onDragEnd={(_, info) => {
                  if (shouldDismissSwipe(info, historyPanelRef.current)) setHistoryOpen(false);
                }}
                className="flex max-h-[78%] flex-col overflow-hidden rounded-t-[28px] bg-card shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className="flex h-8 shrink-0 touch-none items-center justify-center"
                  aria-hidden
                  onPointerDown={(e) => startSwipeDown(e, historyPanelRef.current, historyDragControls)}
                >
                  <div className="h-1 w-9 rounded-full bg-border" />
                </div>
                <div
                  className="flex shrink-0 touch-none select-none items-center justify-between gap-2 border-b border-border px-4 pb-3 pt-1"
                  onPointerDown={(e) => startSwipeDown(e, historyPanelRef.current, historyDragControls, { zone: 100 })}
                >
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-bold text-ink">对话历史</h3>
                    <p className="mt-0.5 text-[11px] text-ink-faint">仅保存在本机 · 报告图片不保存 · 最多 20 条</p>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭历史"
                    onClick={() => setHistoryOpen(false)}
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-ink-soft active:scale-90"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+18px)] pt-3">
                  {history.length === 0 ? (
                    <p className="py-10 text-center text-[12.5px] text-ink-faint">还没有保存的对话</p>
                  ) : (
                    <div className="space-y-2">
                      {history.map((conv) => {
                        const active = conv.id === activeConvId;
                        return (
                          <div
                            key={conv.id}
                            className={cn(
                              'flex items-center gap-2 rounded-[16px] border px-3 py-2.5',
                              active ? 'border-primary/40 bg-primary-soft/45' : 'border-border bg-background',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => openConversation(conv)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                                <span className="truncate">{conv.title}</span>
                                {active && <span className="tag-pill t-violet shrink-0">当前</span>}
                              </p>
                              <p className="mt-0.5 text-[10.5px] text-ink-faint">
                                {fmtChatTime(conv.updatedAt)} · {conv.messages.length} 条消息
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label={`删除对话 ${conv.title}`}
                              onClick={() => deleteConversation(conv.id)}
                              className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-ink-faint active:scale-90"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}