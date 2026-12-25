// 大模型对话服务：触库层（读 AI 配置），领域层只负责 HTTP 调用。
// 支持流式输出与停止生成；对话历史仅保存在本机偏好（报告图片不落库），可回看 / 删除 / 切换。
// 支持随消息上传病历 / 检查报告图片（含 PDF）：文字型 PDF 提取文本发送，扫描件按页交给视觉模型；
// 报告分析结果会尝试从回复末尾的 json 代码块解析为结构化「核保分析卡」。
// EXPORTS: ChatMessage, ChatConversation, ReportAnalysis, askAi, hasAiModel, listAiModels, newChatMessage,
//          loadChatHistory, saveChatConversation, removeChatConversation, CHAT_SYSTEM_PROMPT
import {
  callChatCompletionStream,
  modelSupportsVision,
  usableEntries,
  type AiConfig,
  type ChatApiMessage,
  type ChatContentPart,
} from '@/domain/ai';
import type { ReportImage } from '@/lib/reportImage';
import { readPref, writePref } from '@/lib/prefs';
import { getAiConfig } from './aiConfig';

export interface ReportAnalysis {
  title: string;
  findings: { name: string; detail?: string }[];
  conclusions: { insurance: string; result: string; note?: string }[];
  materials: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  /** 用户随消息上传的报告图片（仅内存，不落库） */
  images?: ReportImage[];
  /** 报告分析生成的结构化核保卡（仅助手消息，可选） */
  analysis?: ReportAnalysis;
  /** 用户主动停止 / 超时中断，保留已生成的部分内容 */
  stopped?: boolean;
  /** 历史回看用：原消息带过的附件数量（附件本身不保存） */
  attachmentCount?: number;
}

export interface ChatConversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

const CHAT_HISTORY_KEY = 'chat.history.v1';
const MAX_HISTORY_CONVS = 20;
const MAX_CONV_MESSAGES = 40;

export const CHAT_SYSTEM_PROMPT = [
  '你是保险核保领域的专业助手，服务于保险代理人、经纪人与规划师。',
  '回答需专业、客观、简洁，优先给出可执行的沟通要点。',
  '涉及具体疾病核保结论时，明确说明「仅供参考，正式结论以保险公司为准」。',
  '不评价同业公司，不推荐具体保险产品，不编造条款与数据。',
  '用中文回答，条理清晰，必要时分点说明。',
  '当用户上传病历、检查报告或体检报告图片时，先逐项提炼：疾病或异常名称、分级/分期、关键检查值、诊断意见、检查日期；再按寿险、重疾险、医疗险、意外险给出核保参考、需要补充的资料与常见结论区间。',
  '看不清、遮挡或信息缺失的项目要明确说明「图片中未显示」，绝不猜测或编造检查结果。',
  '分析病历与报告时注意保护客户隐私，提醒不要上传与核保无关的敏感个人信息。',
].join('\n');

const VISION_FORMAT_INSTRUCTION = [
  '请按下面顺序回答：',
  '1）先用简洁中文给出报告解读、核保关注点和沟通建议；',
  '2）最后附一个 json 代码块（只包含 json，不要额外解释），用于生成可分享的「核保分析卡」，格式：',
  '```json',
  '{"title":"报告核保参考","findings":[{"name":"疾病或异常名称","detail":"分级/数值/日期等关键信息"}],"conclusions":[{"insurance":"寿险","result":"标体/加费/除外/延期/拒保/需补充资料","note":"简要依据"}],"materials":["需要补充的资料"]}',
  '```',
  'conclusions 尽量覆盖寿险、重疾险、医疗险、防癌险、意外险；图片中未显示的信息写「图片中未显示」，不要编造。',
].join('\n');

function makeId(): string {
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function newChatMessage(
  role: ChatMessage['role'],
  content: string,
  images?: ReportImage[],
  analysis?: ReportAnalysis,
  stopped?: boolean,
): ChatMessage {
  return {
    id: makeId(),
    role,
    content,
    createdAt: Date.now(),
    ...(images?.length ? { images } : {}),
    ...(analysis ? { analysis } : {}),
    ...(stopped ? { stopped } : {}),
  };
}

/** 是否有可用模型配置（至少一条填齐地址 / Key / 模型） */
export function hasAiModel(): boolean {
  const cfg: AiConfig = getAiConfig();
  return usableEntries(cfg).length > 0;
}

/** 当前可选的模型列表（前端输入框的模型选择用；vision 标记是否支持图片识别） */
export function listAiModels(): { id: string; label: string; provider: string; isDefault: boolean; vision: boolean }[] {
  const cfg = getAiConfig();
  const def = cfg.activeId;
  return usableEntries(cfg).map((e, i) => ({
    id: e.id,
    label: (e.label ?? '').trim() || e.model.trim(),
    provider: e.provider,
    isDefault: def ? e.id === def : i === 0,
    vision: modelSupportsVision(e),
  }));
}

/** 把一条会话消息转成 OpenAI 兼容的 content：文字版 PDF 直接并进文本；有图片才转多模态数组 */
function toApiContent(m: ChatMessage, extraText?: string): string | ChatContentPart[] {
  if (!m.images?.length) return extraText ? `${m.content}\n\n${extraText}` : m.content;
  const textDocs = m.images.filter((i) => i.text && i.text.trim());
  const pics = m.images.filter((i) => !i.text || !i.text.trim());
  const base = [m.content.trim() || '请分析我上传的病历/检查报告，并给出疾病核保参考。', extraText].filter(Boolean).join('\n\n');
  const docsBlock = textDocs.length
    ? `以下为上传报告的文字内容：\n${textDocs.map((d) => `【${d.name}】\n${d.text}`).join('\n\n')}`
    : '';
  if (pics.length === 0) return docsBlock ? `${base}\n\n${docsBlock}` : base;
  const parts: ChatContentPart[] = [{ type: 'text', text: docsBlock ? `${base}\n\n${docsBlock}` : base }];
  for (const img of pics) parts.push({ type: 'image_url', image_url: { url: img.dataUrl } });
  return parts;
}

function sanitizeAnalysis(raw: unknown): ReportAnalysis | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
  const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const findings = arr(o.findings)
    .map((x) => ({ name: str(x.name, 40), detail: str(x.detail, 120) }))
    .filter((x) => x.name)
    .slice(0, 12);
  const conclusions = arr(o.conclusions)
    .map((x) => ({ insurance: str(x.insurance, 12), result: str(x.result, 40), note: str(x.note, 100) }))
    .filter((x) => x.insurance && x.result)
    .slice(0, 8);
  const materials = (Array.isArray(o.materials) ? o.materials : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 10);
  if (!findings.length && !conclusions.length) return null;
  return { title: str(o.title, 24) || '报告核保参考', findings, conclusions, materials };
}

/** 从模型回复末尾的 ```json 代码块抽出结构化分析卡；抽不到时降级为纯文本回复 */
export function extractReportAnalysis(content: string): { text: string; analysis?: ReportAnalysis } {
  const fence = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  let last: { full: string; body: string } | null = null;
  while ((match = fence.exec(content))) {
    if (/"findings"|"conclusions"/.test(match[1])) last = { full: match[0], body: match[1] };
  }
  if (last) {
    try {
      const parsed = sanitizeAnalysis(JSON.parse(last.body.trim()));
      if (parsed) {
        const text = content.replace(last.full, '').trim();
        return { text: text || '已根据报告整理核保参考，详见上方分析卡。', analysis: parsed };
      }
    } catch {
      /* 不是合法 JSON 就当普通文本展示 */
    }
  }
  return { text: content };
}

/**
 * 发起一轮对话：把历史消息折叠进请求（最近 12 条，控制 token）。
 * 流式输出：onDelta 持续回传当前累计文本；signal 用于「停止生成」。
 * modelId 为空时用默认模型。失败抛错，由 UI 捕获展示为助手错误消息（不中断会话）。
 */
export async function askAi(
  history: ChatMessage[],
  question: string,
  modelId?: string | null,
  images: ReportImage[] = [],
  opts: { signal?: AbortSignal; onDelta?: (fullText: string) => void } = {},
): Promise<ChatMessage> {
  const cfg = getAiConfig();
  const context: ChatApiMessage[] = history.slice(-12).map((m) => ({ role: m.role, content: toApiContent(m) }));
  const current: ChatApiMessage = {
    role: 'user',
    content: toApiContent(
      { id: 'current', role: 'user', content: question, createdAt: 0, images },
      images.length ? VISION_FORMAT_INSTRUCTION : undefined,
    ),
  };
  let streamed = '';
  try {
    const content = await callChatCompletionStream(
      cfg,
      [{ role: 'system', content: CHAT_SYSTEM_PROMPT }, ...context, current],
      0.4,
      modelId,
      {
        signal: opts.signal,
        onDelta: (full) => {
          streamed = full;
          opts.onDelta?.(full);
        },
      },
    );
    if (images.length) {
      const { text, analysis } = extractReportAnalysis(content);
      return newChatMessage('assistant', text, undefined, analysis);
    }
    return newChatMessage('assistant', content);
  } catch (e) {
    const aborted = !!opts.signal?.aborted
      || (e instanceof Error && (e.name === 'AbortError' || /abort/i.test(e.message)));
    if (aborted) {
      const partial = streamed.trim();
      if (partial) {
        if (images.length) {
          const { text, analysis } = extractReportAnalysis(partial);
          return newChatMessage('assistant', text || partial, undefined, analysis, true);
        }
        return newChatMessage('assistant', partial, undefined, undefined, true);
      }
      throw e instanceof Error ? e : new Error(String(e));
    }
    const msg = e instanceof Error ? e.message : String(e);
    const looksLikeVisionIssue = /4\d\d|image|vision|multimodal|模态|图片|unsupported/i.test(msg);
    if (images.length && looksLikeVisionIssue) {
      throw new Error(`${msg}（当前模型可能不支持图片识别；请到设置切换支持视觉的模型，如 GPT-4o、Qwen-VL、GLM-4V 等后重试）`);
    }
    throw e instanceof Error ? e : new Error(msg);
  }
}

/** 读取本机对话历史（新的在前） */
export function loadChatHistory(): ChatConversation[] {
  try {
    const raw = readPref<unknown>(CHAT_HISTORY_KEY, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter((x): x is ChatConversation => {
      if (!x || typeof x !== 'object') return false;
      const c = x as ChatConversation;
      return typeof c.id === 'string' && typeof c.title === 'string' && typeof c.updatedAt === 'number' && Array.isArray(c.messages);
    });
  } catch {
    return [];
  }
}

/** 保存一轮对话：同 id 覆盖并置顶，最多保留 20 个会话；附件图片不落库 */
export function saveChatConversation(conv: ChatConversation): ChatConversation[] {
  const stored: ChatConversation = {
    ...conv,
    updatedAt: Date.now(),
    messages: conv.messages.slice(-MAX_CONV_MESSAGES).map((m) => {
      const { images, ...rest } = m;
      return {
        ...rest,
        ...(images?.length || m.attachmentCount ? { attachmentCount: images?.length ?? m.attachmentCount } : {}),
      };
    }),
  };
  const rest = loadChatHistory().filter((c) => c.id !== conv.id);
  const next = [stored, ...rest].slice(0, MAX_HISTORY_CONVS);
  writePref(CHAT_HISTORY_KEY, next);
  return next;
}

/** 删除一条历史对话 */
export function removeChatConversation(id: string): ChatConversation[] {
  const next = loadChatHistory().filter((c) => c.id !== id);
  writePref(CHAT_HISTORY_KEY, next);
  return next;
}