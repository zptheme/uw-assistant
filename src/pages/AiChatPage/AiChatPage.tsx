// AI 核保问答（方向 A · 对话模式）：渐变头 + 气泡对话 + 输入框。
// 会话只在内存（不落库）—— 避免污染「评估记录」业务数据；每条回复可复制 / 分享到微信。
// EXPORTS: default AiChatPage
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, RotateCcw, Share2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { AppBar, Mascot } from '@/components/app';
import { IcSpark } from '@/components/icons';
import { AIChatComposer, AIThinkingLoader, PromptLibrary, type PromptGroup } from '@/components/motion';
import { askAi, listAiModels, newChatMessage, type ChatMessage } from '@/services/aiChat';
import { copyWithToast } from '@/lib/clipboard';
import { shareWithToast } from '@/lib/share';
import { haptic } from '@/lib/haptics';
import { EASE_OUT } from '@/lib/motion';
import { readPref, writePref } from '@/lib/prefs';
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

export default function AiChatPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 已配置的模型列表（设置页可存多条）；输入框上方可随时切换，选择记在本机偏好里
  const models = listAiModels();
  const configured = models.length > 0;
  // 选中的模型记在本机偏好里；没选过或已删除时回落到设置页标的默认模型
  const [modelId, setModelId] = useState<string>(() => readPref<string>('chat.modelId.v1', ''));
  const selectedModelId = models.some((m) => m.id === modelId)
    ? modelId
    : (models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? '');
  const pickModel = (id: string) => {
    haptic();
    setModelId(id);
    writePref('chat.modelId.v1', id);
  };
  // 从知识库 / 案例详情带过来的病名：只自动发一次，避免刷新或依赖变化时重复提问
  const autoQ = (params.get('q') ?? '').trim();
  const autoSent = useRef(false);
  // 没配模型时不做自动提问，只把病名预填进输入框，用户配好模型再发
  const [input, setInput] = useState(() => (autoQ && !configured ? autoQ : ''));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback((instant = false) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: instant ? 'auto' : 'smooth' });
    });
  }, []);

  // 键盘展开/收起会改变可视高度：消息区被压缩后要把最后一条贴回底部，
  // 否则正在生成的长回答会被键盘切掉一半。
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const pin = () => scrollToBottom(true);
    vv.addEventListener('resize', pin);
    return () => vv.removeEventListener('resize', pin);
  }, [scrollToBottom]);

  /** 点消息区即收起键盘（除安卓返回键之外的第二个出口，与微信一致） */
  const closeKeyboard = useCallback(() => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.blur();
  }, []);

  const send = useCallback(async (text?: string) => {
    const question = (text ?? input).trim();
    if (!question || sending) return;
    if (!configured) {
      toast.error('请先在「设置 → AI 模型配置」添加模型');
      return;
    }
    haptic();
    const userMsg = newChatMessage('user', question);
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);
    scrollToBottom();
    try {
      const reply = await askAi([...messages, userMsg], question, selectedModelId);
      setMessages((prev) => [...prev, reply]);
      haptic(8);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      setMessages((prev) => [...prev, newChatMessage('assistant', `⚠️ 调用失败：${reason}\n\n请检查设置中的模型配置与网络后重试。`)]);
      toast.error('模型调用失败，请检查配置');
    } finally {
      setSending(false);
      scrollToBottom();
    }
  }, [input, sending, configured, messages, scrollToBottom, selectedModelId]);

  // 带 ?q= 进来：自动问一次（没配模型时已在上面预填，不弹错误）
  useEffect(() => {
    if (!autoQ || !configured || autoSent.current) return;
    autoSent.current = true;
    void send(autoQ);
  }, [autoQ, configured, send]);

  const resetChat = useCallback(() => {
    haptic();
    setMessages([]);
    setInput('');
    setSending(false);
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);

  return (
    <div className="chat-screen flex h-full min-h-0 flex-col overflow-hidden">
      <AppBar title="问小保" />

      <div
        ref={scrollRef}
        className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3"
        onPointerDown={closeKeyboard}
      >
        {!configured && (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="mb-3 flex w-full items-start gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-2.5 text-left text-[0.8125rem] leading-relaxed text-primary"
          >
            <IcSpark size={16} className="mt-0.5 shrink-0" />
            <span>尚未配置大模型。到「设置 → AI 模型配置」添加后即可问答；未配置时知识库检索照常可用。</span>
          </button>
        )}

        {messages.length === 0 ? (
          <div className="flex flex-col gap-4 pt-2">
            <div className="relative overflow-hidden rounded-[28px] border border-border bg-card px-5 pb-5 pt-5 shadow-[var(--shadow-card)]">
              <div className="dot-grid absolute -right-3 -top-3 size-[120px] rounded-[34px] opacity-70" aria-hidden />
              <div className="relative flex items-center gap-3.5">
                <span className="flex size-[76px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft">
                  <Mascot size={72} />
                </span>
                <div className="min-w-0">
                  <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-ink">
                    我是<span className="text-grad">小保</span>
                  </h1>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">
                    疾病核保、告知要点、结论解读都能问。
                  </p>
                </div>
              </div>
            </div>
            <PromptLibrary groups={PROMPT_GROUPS} onPick={(s) => void send(s)} />
            <p className="text-center text-[0.6875rem] leading-relaxed text-ink-faint">
              AI 回答仅供展业沟通参考，不构成核保承诺。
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
                  <div className={`min-w-0 ${m.role === 'user' ? 'max-w-[86%]' : 'max-w-[92%]'}`}>
                    <div
                      className={
                        m.role === 'user'
                          ? 'whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-[image:var(--primary-grad)] px-3.5 py-2.5 text-[13px] leading-relaxed text-primary-foreground shadow-[0_6px_16px_hsl(234_100%_68%/0.24)]'
                          : 'whitespace-pre-wrap break-words rounded-[20px] rounded-bl-md border border-border bg-card px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-soft shadow-[var(--shadow-card)]'
                      }
                    >
                      {m.content}
                    </div>
                    {m.role === 'assistant' && (
                      <div className="mt-1 flex gap-1">
                        <button
                          type="button"
                          onClick={() => void copyWithToast(m.content, '回复已复制')}
                          className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[0.75rem] text-ink-faint transition-colors hover:bg-muted hover:text-ink"
                        >
                          <Copy className="size-3" /> 复制
                        </button>
                        <button
                          type="button"
                          onClick={() => void shareWithToast(m.content, 'AI 核保问答', '已复制，可粘贴到微信')}
                          className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[0.75rem] text-ink-faint transition-colors hover:bg-muted hover:text-ink"
                        >
                          <Share2 className="size-3" /> 分享
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>

            {sending && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2">
                <span className="rounded-[20px] rounded-bl-md border border-border bg-card px-3 py-2 text-primary">
                  <AIThinkingLoader variant="nodes" />
                </span>
                <span className="text-[0.8125rem] text-ink-faint">小保正在思考…</span>
              </motion.div>
            )}
          </div>
        )}
      </div>

      <div className="chat-input shrink-0 border-t border-border/50 bg-card/80 px-4 pt-2.5 backdrop-blur-xl">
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
                  onClick={() => pickModel(m.id)}
                  className={cn(
                    'h-7 shrink-0 rounded-full border px-3 text-[11.5px] font-semibold transition-colors active:scale-[0.96]',
                    on
                      ? 'border-transparent bg-[image:var(--primary-grad)] text-primary-foreground shadow-[0_4px_12px_hsl(234_100%_68%/0.28)]'
                      : 'border-card-border bg-card text-ink-soft',
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        )}
        <AIChatComposer
          value={input}
          onChange={setInput}
          onSend={() => void send()}
          sending={sending}
          sendDisabled={!configured}
          onFocus={() => scrollToBottom(true)}
        />
      </div>
    </div>
  );
}
