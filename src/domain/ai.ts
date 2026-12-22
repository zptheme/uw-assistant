// 国内 AI 模型接入（OpenAI 兼容 Chat Completions）：多服务商多模型同时配置
//
// ⚠️ 本模块是**纯领域层**：只有服务商清单、类型与一次 HTTP 调用，不碰数据库。
//    配置的读写在 services/aiConfig.ts（落库），页面改从那里取 —— 这样换存储实现时
//    这里一行都不用动。
//
// EXPORTS: AI_PROVIDERS, ModelOption, AiProviderPreset, ModelEntry, AiConfig, DEFAULT_AI_CONFIG,
//          migrateLegacy, getEntry, callChatCompletion

export interface ModelOption {
  /** 实际传给 API 的 model 参数 */
  id: string;
  /** 显示名 */
  label: string;
  /** 备注标签：免费 / 推理 / 快速 / 多模态 / 自动跟版 */
  tag?: '免费' | '推理' | '快速' | '多模态' | '自动跟版';
}

export interface AiProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  /** 推荐模型列表 */
  models: ModelOption[];
  /** 获取 API Key 的官方地址 */
  keyUrl: string;
  /** 官方文档/定价页 */
  docsUrl?: string;
}

export const AI_PROVIDERS: AiProviderPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/chat/completions',
    models: [
      { id: 'deepseek-flash', label: 'DeepSeek V4 Flash', tag: '快速' },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', tag: '推理' },
    ],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    models: [
      { id: 'glm-5.3', label: 'GLM-5.3 旗舰', tag: '推理' },
      { id: 'glm-5.3-flash', label: 'GLM-5.3 Flash', tag: '免费' },
      { id: 'glm-4.6', label: 'GLM-4.6', tag: '推理' },
      { id: 'glm-4.7-flash', label: 'GLM-4.7 Flash', tag: '免费' },
    ],
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    docsUrl: 'https://docs.bigmodel.cn/cn/guide/models/text/glm-4.6',
  },
  {
    id: 'qwen',
    name: '通义千问（百炼）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    models: [
      { id: 'qwen3.8-max', label: 'Qwen3.8 Max', tag: '推理' },
      { id: 'qwen3.7-plus', label: 'Qwen3.7 Plus', tag: '快速' },
      { id: 'qwen3.8-flash', label: 'Qwen3.8 Flash', tag: '快速' },
    ],
    keyUrl: 'https://bailian.console.aliyun.com/?apiKey=1#/api-key',
    docsUrl: 'https://help.aliyun.com/zh/model-studio/getting-started/models',
  },
  {
    id: 'moonshot',
    name: '月之暗面 Kimi',
    baseUrl: 'https://api.moonshot.cn/v1/chat/completions',
    models: [
      { id: 'kimi-k3', label: 'Kimi K3 旗舰', tag: '推理' },
      { id: 'kimi-k2.6', label: 'Kimi K2.6', tag: '多模态' },
    ],
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    docsUrl: 'https://platform.moonshot.cn/docs/overview',
  },
  {
    id: 'doubao',
    name: '火山方舟 豆包',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
    models: [
      { id: 'doubao-seed-2.1-pro', label: 'Doubao Seed 2.1 Pro', tag: '推理' },
      { id: 'doubao-seed-2.1-turbo', label: 'Doubao Seed 2.1 Turbo', tag: '快速' },
      { id: 'doubao-seed-evolving', label: 'Doubao Seed Evolving', tag: '自动跟版' },
    ],
    keyUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
    docsUrl: 'https://www.volcengine.com/docs/82379/2549861',
  },
  {
    id: 'siliconflow',
    name: '硅基流动（含免费模型）',
    baseUrl: 'https://api.siliconflow.cn/v1/chat/completions',
    models: [
      { id: 'deepseek-ai/DeepSeek-V4-Pro', label: 'DeepSeek V4 Pro', tag: '推理' },
      { id: 'deepseek-ai/DeepSeek-V4-Flash', label: 'DeepSeek V4 Flash', tag: '快速' },
      { id: 'Qwen/Qwen3.6-27B', label: 'Qwen3.6-27B 开源', tag: '快速' },
      { id: 'THUDM/GLM-4-9B-Chat', label: 'GLM-4-9B', tag: '免费' },
      { id: 'Qwen/Qwen2.5-7B-Instruct', label: 'Qwen2.5-7B', tag: '免费' },
    ],
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
    docsUrl: 'https://docs.siliconflow.cn/cn/userguide/quickstart',
  },
  {
    id: 'custom',
    name: '自定义 OpenAI 兼容',
    baseUrl: '',
    models: [],
    keyUrl: '',
    docsUrl: '',
  },
];

/** 一条模型配置：可跨服务商同时配多条 */
export interface ModelEntry {
  id: string;
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  label?: string;
}

export interface AiConfig {
  entries: ModelEntry[];
  /** 默认模型 id：设置页「设为默认」写入；前端下拉未单独选择时用它 */
  activeId?: string;
}

export const DEFAULT_AI_CONFIG: AiConfig = { entries: [] };

function genId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** 新建一条空的模型配置（服务商默认自定义，待用户填写后保存） */
export function newModelEntry(partial: Partial<ModelEntry> = {}): ModelEntry {
  return { id: genId(), provider: 'custom', baseUrl: '', apiKey: '', model: '', label: '', ...partial };
}

/** 模型显示名：优先用户起的显示名称，其次模型 id */
export function entryLabel(e: ModelEntry): string {
  return (e.label ?? '').trim() || e.model.trim() || e.provider || '未命名模型';
}

/** 真正可调用的一条配置：地址、Key、模型三者齐全 */
export function isEntryUsable(e: ModelEntry): boolean {
  return !!(e.baseUrl.trim() && e.apiKey.trim() && e.model.trim());
}

/** 全部可调用的模型（设置页与前端下拉用这一份） */
export function usableEntries(cfg: AiConfig): ModelEntry[] {
  return cfg.entries.filter(isEntryUsable);
}

/** 取要用的那条：显式指定 > 默认 activeId > 第一条可用的 > 第一条 */
export function resolveEntry(cfg: AiConfig, entryId?: string | null): ModelEntry | null {
  if (entryId) {
    const hit = cfg.entries.find((e) => e.id === entryId);
    if (hit) return hit;
  }
  if (cfg.activeId) {
    const hit = cfg.entries.find((e) => e.id === cfg.activeId);
    if (hit) return hit;
  }
  return usableEntries(cfg)[0] ?? cfg.entries[0] ?? null;
}

/** 从旧版 {provider, apiKey, baseUrl, models: []} 迁移成 entries（纯函数，写库由调用方负责） */
export function migrateLegacy(raw: Record<string, unknown>): AiConfig {
  const entries: ModelEntry[] = [];
  const oldProvider = typeof raw.provider === 'string' ? raw.provider : '';
  const oldApiKey = typeof raw.apiKey === 'string' ? raw.apiKey : '';
  const oldBaseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl : '';
  const oldModels = Array.isArray(raw.models) ? (raw.models as string[]) : [];
  const preset = AI_PROVIDERS.find((p) => p.id === oldProvider);
  const baseUrl = oldBaseUrl || preset?.baseUrl || '';
  for (const m of oldModels) {
    if (!m) continue;
    entries.push({ id: genId(), provider: oldProvider || 'custom', baseUrl, apiKey: oldApiKey, model: m });
  }
  return { entries };
}

/** 按 index 取一条模型配置，越界回退第一条 */
export function getEntry(cfg: AiConfig, index: number): ModelEntry | null {
  if (!cfg.entries.length) return null;
  return cfg.entries[Math.min(Math.max(0, index), cfg.entries.length - 1)];
}

/** 调用 OpenAI 兼容聊天接口。entryId 为空时用默认模型（activeId → 第一条可用）。失败抛错，由 UI 捕获展示。 */
export async function callChatCompletion(
  cfg: AiConfig,
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  temperature = 0.3,
  entryId?: string | null,
): Promise<string> {
  const entry = resolveEntry(cfg, entryId);
  if (!entry || !entry.apiKey.trim()) throw new Error('未配置 API Key，请先在「设置 → AI 模型配置」中添加');
  if (!entry.baseUrl.trim()) throw new Error('缺少接口地址（baseUrl）');
  if (!entry.model.trim()) throw new Error('请选择模型');
  const resp = await fetch(entry.baseUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey.trim()}` },
    body: JSON.stringify({ model: entry.model.trim(), messages, temperature }),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`接口返回 ${resp.status}：${text.slice(0, 300)}`);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('接口返回格式异常，未找到 choices[0].message.content');
  return content as string;
}
