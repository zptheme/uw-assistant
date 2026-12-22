// 大模型对话服务：触库层（读 AI 配置），领域层只负责 HTTP 调用。
// 会话消息保留在页面内存（不落库）—— 对话是临时问答，不进「评估记录」，避免污染业务数据。
// EXPORTS: ChatMessage, askAi, CHAT_SYSTEM_PROMPT
import { callChatCompletion, usableEntries, type AiConfig } from '@/domain/ai';
import { getAiConfig } from './aiConfig';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export const CHAT_SYSTEM_PROMPT = [
  '你是保险核保领域的专业助手，服务于保险代理人、经纪人与规划师。',
  '回答需专业、客观、简洁，优先给出可执行的沟通要点。',
  '涉及具体疾病核保结论时，明确说明「仅供参考，正式结论以保险公司为准」。',
  '不评价同业公司，不推荐具体保险产品，不编造条款与数据。',
  '用中文回答，条理清晰，必要时分点说明。',
].join('\n');

function makeId(): string {
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function newChatMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return { id: makeId(), role, content, createdAt: Date.now() };
}

/** 是否有可用模型配置（至少一条填齐地址 / Key / 模型） */
export function hasAiModel(): boolean {
  const cfg: AiConfig = getAiConfig();
  return usableEntries(cfg).length > 0;
}

/** 当前可选的模型列表（前端输入框的模型选择用） */
export function listAiModels(): { id: string; label: string; provider: string; isDefault: boolean }[] {
  const cfg = getAiConfig();
  const def = cfg.activeId;
  return usableEntries(cfg).map((e, i) => ({
    id: e.id,
    label: (e.label ?? '').trim() || e.model.trim(),
    provider: e.provider,
    isDefault: def ? e.id === def : i === 0,
  }));
}

/**
 * 发起一轮对话：把历史消息折叠进请求（最近 12 条，控制 token）。
 * modelId 为空时用默认模型。失败抛错，由 UI 捕获展示为助手错误消息（不落库、不中断会话）。
 */
export async function askAi(history: ChatMessage[], question: string, modelId?: string | null): Promise<ChatMessage> {
  const cfg = getAiConfig();
  const context = history.slice(-12).map((m) => ({ role: m.role, content: m.content }));
  const content = await callChatCompletion(
    cfg,
    [{ role: 'system', content: CHAT_SYSTEM_PROMPT }, ...context, { role: 'user', content: question }],
    0.4,
    modelId,
  );
  return newChatMessage('assistant', content);
}
