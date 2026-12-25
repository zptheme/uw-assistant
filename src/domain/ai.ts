// 国内 AI 模型接入（OpenAI 兼容 Chat Completions）：多服务商多模型同时配置
//
// ⚠️ 本模块是**纯领域层**：只有服务商清单、类型与一次 HTTP 调用，不碰数据库。
//    配置的读写在 services/aiConfig.ts（落库），页面改从那里取 —— 这样换存储实现时
//    这里一行都不用动。
//
// EXPORTS: AI_PROVIDERS, ModelOption, AiProviderPreset, ModelEntry, AiConfig, DEFAULT_AI_CONFIG,
//          migrateLegacy, getEntry, callChatCompletion, callChatCompletionStream, isLikelyVisionModel,
//          modelSupportsVision, testModelEntry, fetchModelList, testVisionCapability

export interface ModelOption {
  /** 实际传给 API 的 model 参数 */
  id: string;
  /** 显示名 */
  label: string;
  /** 备注标签：免费 / 推理 / 快速 / 多模态 / 自动跟版 */
  tag?: '免费' | '推理' | '快速' | '多模态' | '自动跟版';
  /** 是否支持图片/报告等视觉输入 */
  vision?: boolean;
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
      { id: 'glm-4v-plus', label: 'GLM-4V Plus', tag: '多模态', vision: true },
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
      { id: 'qwen-vl-max', label: 'Qwen-VL Max', tag: '多模态', vision: true },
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
      { id: 'kimi-k2.6', label: 'Kimi K2.6', tag: '多模态', vision: true },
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
  /** 是否支持图片 / 报告识别；未设置时按模型名自动判断 */
  vision?: boolean;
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
/** 按模型名粗判是否视觉/多模态模型（用户可在设置页手动覆盖） */
export function isLikelyVisionModel(model: string | undefined | null): boolean {
  const m = (model ?? '').toLowerCase();
  if (!m) return false;
  return /(^|[^a-z])(vl|vision|omni)([^a-z]|$)|多模态|gpt-4o|gpt-4\.1|gpt-5|o[34]-|gemini|claude|glm-4v|glm-4\.5v|glm-5v|glm-6v|kimi-k2\.6|qwen.*vl|qvq|pixtral|llava|minicpm-v|internvl|doubao.*(vision|vl)/i.test(m);
}

/** 当前配置是否可作为视觉模型使用：显式开关优先，其次按模型名推断 */
export function modelSupportsVision(e: Pick<ModelEntry, 'model' | 'vision'> | null | undefined): boolean {
  if (!e) return false;
  if (typeof e.vision === 'boolean') return e.vision;
  return isLikelyVisionModel(e.model);
}

/** 测试某条模型配置的连通性：发一条极短消息，返回耗时与可读结果（不抛错） */
export async function testModelEntry(entry: ModelEntry): Promise<{ ok: boolean; message: string; ms: number }> {
  if (!entry.baseUrl.trim() || !entry.model.trim() || !entry.apiKey.trim()) {
    return { ok: false, message: '请先填全接口地址、模型与 API Key', ms: 0 };
  }
  const started = Date.now();
  try {
    const resp = await fetch(entry.baseUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey.trim()}` },
      body: JSON.stringify({
        model: entry.model.trim(),
        messages: [{ role: 'user', content: '请只回复：连接正常' }],
        temperature: 0,
        max_tokens: 16,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const ms = Date.now() - started;
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { ok: false, message: `接口返回 ${resp.status}${text ? `：${text.replace(/\s+/g, ' ').slice(0, 120)}` : ''}`, ms };
    }
    const data = await resp.json().catch(() => null);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, message: '接口已响应，但未返回有效内容（请检查模型名与接口地址）', ms };
    }
    return { ok: true, message: `连接正常 · ${ms}ms`, ms };
  } catch (err) {
    const ms = Date.now() - started;
    const raw = err instanceof Error ? err.message : String(err);
    const friendly = /timeout|abort|timed out/i.test(raw)
      ? '请求超时，请检查网络或接口地址'
      : /Failed to fetch|NetworkError|Load failed/i.test(raw)
        ? '网络请求失败（接口地址不可达或跨域被拒）'
        : raw;
    return { ok: false, message: friendly, ms };
  }
}

/** 由聊天接口地址推导模型列表地址（/chat/completions → /models） */
export function modelsEndpoint(baseUrl: string): string {
  const u = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(u)) return u.replace(/\/chat\/completions$/i, '/models');
  if (/\/v\d+$/i.test(u)) return `${u}/models`;
  return `${u}/models`;
}

/** 拉取服务商可用模型列表（OpenAI 兼容 GET /models）。失败不抛错，返回可读原因。 */
export async function fetchModelList(
  entry: Pick<ModelEntry, 'baseUrl' | 'apiKey'>,
): Promise<{ ok: boolean; models: string[]; message: string }> {
  if (!entry.baseUrl.trim() || !entry.apiKey.trim()) {
    return { ok: false, models: [], message: '请先填写接口地址与 API Key' };
  }
  try {
    const resp = await fetch(modelsEndpoint(entry.baseUrl), {
      method: 'GET',
      headers: { Authorization: `Bearer ${entry.apiKey.trim()}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { ok: false, models: [], message: `接口返回 ${resp.status}${text ? `：${text.replace(/\s+/g, ' ').slice(0, 100)}` : ''}（可手动填写模型名）` };
    }
    const data = await resp.json().catch(() => null);
    const raw: unknown[] = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : [];
    const ids: string[] = Array.from(new Set<string>(
      raw
        .map((x: unknown) => {
          if (typeof x === 'string') return x;
          const o = x as { id?: string; name?: string; model?: string } | null;
          return o?.id ?? o?.name ?? o?.model ?? '';
        })
        .filter((x): x is string => typeof x === 'string' && !!x.trim())
        .map((x) => x.trim()),
    )).sort();
    if (!ids.length) return { ok: false, models: [], message: '接口未返回模型列表，请手动填写模型名' };
    return { ok: true, models: ids.slice(0, 300), message: `已拉取 ${ids.length} 个模型` };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const friendly = /timeout|abort|timed out/i.test(raw)
      ? '拉取超时，请检查网络后重试'
      : /Failed to fetch|NetworkError|Load failed/i.test(raw)
        ? '无法访问模型列表接口（部分服务商不支持，请手动填写模型名）'
        : raw;
    return { ok: false, models: [], message: friendly };
  }
}

/** 生成一张 32×32 纯红测试图（data URL），用于检测模型是否真的支持图片输入 */
function makeVisionTestImage(): string {
  try {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 32, 32);
    return c.toDataURL('image/png');
  } catch {
    return '';
  }
}

/** 测试模型识图能力：发一张纯红小图，模型能正常返回文字即视为支持（可能产生极少量 token） */
export async function testVisionCapability(entry: ModelEntry): Promise<{ ok: boolean; message: string; ms: number }> {
  if (!isEntryUsable(entry)) return { ok: false, message: '请先填全接口地址、模型与 API Key', ms: 0 };
  const img = makeVisionTestImage();
  if (!img) return { ok: false, message: '当前环境无法生成测试图片', ms: 0 };
  const started = Date.now();
  try {
    const resp = await fetch(entry.baseUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey.trim()}` },
      body: JSON.stringify({
        model: entry.model.trim(),
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: '这张测试图的主色是什么？请只回复颜色。' },
            { type: 'image_url', image_url: { url: img } },
          ],
        }],
        temperature: 0,
        max_tokens: 24,
      }),
      signal: AbortSignal.timeout(30000),
    });
    const ms = Date.now() - started;
    const raw = await resp.text().catch(() => '');
    if (!resp.ok) {
      return { ok: false, message: `接口拒绝图片请求（${resp.status}）：${raw.replace(/\s+/g, ' ').slice(0, 100) || '该模型可能不支持识图'}`, ms };
    }
    let data: { choices?: { message?: { content?: unknown } }[] } | null = null;
    try { data = JSON.parse(raw); } catch { /* 非法 JSON */ }
    const content = data?.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content.trim() : '';
    if (!text) return { ok: false, message: '接口已响应，但没有返回识别结果', ms };
    if (/无法(查看|识别|看到|处理)|不支持.{0,4}(图片|图像)|cannot (view|see|process|recognize).{0,8}image/i.test(text)) {
      return { ok: false, message: `模型似乎未识别图片：${text.slice(0, 60)}`, ms };
    }
    return { ok: true, message: `视觉识别正常 · ${ms}ms`, ms };
  } catch (err) {
    const ms = Date.now() - started;
    const raw = err instanceof Error ? err.message : String(err);
    const friendly = /timeout|abort|timed out/i.test(raw)
      ? '识图测试超时，请检查网络或换用更快的视觉模型'
      : /Failed to fetch|NetworkError|Load failed/i.test(raw)
        ? '网络请求失败（接口地址不可达或跨域被拒）'
        : raw;
    return { ok: false, message: friendly, ms };
  }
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

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatApiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

/** 调用 OpenAI 兼容聊天接口（支持文本 + 图片多模态）。entryId 为空时用默认模型（activeId → 第一条可用）。失败抛错，由 UI 捕获展示。 */
export async function callChatCompletion(
  cfg: AiConfig,
  messages: ChatApiMessage[],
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

export interface StreamCallOptions {
  /** 外部取消信号（用户点「停止生成」时 abort） */
  signal?: AbortSignal;
  /** 每次收到增量时回调：参数为当前已累计的完整文本 */
  onDelta?: (fullText: string) => void;
  /** 超时兜底（毫秒），默认 180 秒 */
  timeoutMs?: number;
}

/** 流式调用 OpenAI 兼容聊天接口（SSE）：边收边回调 onDelta；服务端不支持流式时自动降级普通 JSON。 */
export async function callChatCompletionStream(
  cfg: AiConfig,
  messages: ChatApiMessage[],
  temperature = 0.3,
  entryId?: string | null,
  opts: StreamCallOptions = {},
): Promise<string> {
  const entry = resolveEntry(cfg, entryId);
  if (!entry || !entry.apiKey.trim()) throw new Error('未配置 API Key，请先在「设置 → AI 模型配置」中添加');
  if (!entry.baseUrl.trim()) throw new Error('缺少接口地址（baseUrl）');
  if (!entry.model.trim()) throw new Error('请选择模型');

  const ctrl = new AbortController();
  let timedOut = false;
  const timeoutMs = opts.timeoutMs ?? 180000;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs);
  const onAbort = () => ctrl.abort();
  if (opts.signal) {
    if (opts.signal.aborted) ctrl.abort();
    else opts.signal.addEventListener('abort', onAbort, { once: true });
  }

  let full = '';
  const emit = (piece: string) => {
    if (!piece) return;
    full += piece;
    opts.onDelta?.(full);
  };
  /** 处理一行 SSE；返回 true 表示已收到 [DONE] */
  const handleLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;
    const payload = line.slice(5).trim();
    if (!payload) return false;
    if (payload === '[DONE]') return true;
    try {
      const json = JSON.parse(payload) as { choices?: { delta?: { content?: unknown }; message?: { content?: unknown } }[] };
      const choice = json.choices?.[0];
      const piece = choice?.delta?.content ?? choice?.message?.content;
      if (typeof piece === 'string') emit(piece);
      else if (Array.isArray(piece)) {
        for (const part of piece) {
          const t = (part as { text?: unknown } | null)?.text;
          if (typeof t === 'string') emit(t);
        }
      }
    } catch {
      /* 忽略注释行 / 心跳 / 非 JSON 行 */
    }
    return false;
  };

  try {
    const resp = await fetch(entry.baseUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${entry.apiKey.trim()}` },
      body: JSON.stringify({ model: entry.model.trim(), messages, temperature, stream: true }),
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`接口返回 ${resp.status}：${text.slice(0, 300)}`);
    }
    const ct = (resp.headers.get('content-type') ?? '').toLowerCase();
    if (!ct.includes('text/event-stream')) {
      const raw = await resp.text();
      let parsed: { choices?: { message?: { content?: unknown }; delta?: { content?: unknown } }[] } | null = null;
      try { parsed = JSON.parse(raw); } catch { parsed = null; }
      if (parsed) {
        const content = parsed.choices?.[0]?.message?.content ?? parsed.choices?.[0]?.delta?.content;
        if (typeof content === 'string') { emit(content); return content; }
        throw new Error('接口返回格式异常，未找到回复内容');
      }
      for (const line of raw.split(/\r?\n/)) { if (handleLine(line)) break; }
      if (full.trim()) return full;
      throw new Error('接口返回格式异常，未找到回复内容');
    }
    if (!resp.body) {
      const raw = await resp.text();
      for (const line of raw.split(/\r?\n/)) { if (handleLine(line)) break; }
      if (full.trim()) return full;
      throw new Error('接口已响应，但未返回有效内容');
    }

    const reader = resp.body.getReader();
    // 即使某些 WebView / 代理在 abort 时没有中断 body 读取，也主动取消 reader，保证「停止生成」立即生效
    const cancelReader = () => { void reader.cancel().catch(() => undefined); };
    if (ctrl.signal.aborted) cancelReader();
    else ctrl.signal.addEventListener('abort', cancelReader, { once: true });
    const decoder = new TextDecoder();
    let buffer = '';
    let finished = false;
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) handleLine(buffer);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (handleLine(line)) { finished = true; break; }
      }
    }
    if (finished) { try { await reader.cancel(); } catch { /* 已结束 */ } }
    if (ctrl.signal.aborted) {
      if (timedOut) throw new Error('生成超时，请检查网络或稍后重试');
      throw new DOMException('已停止生成', 'AbortError');
    }
    if (!full.trim()) throw new Error('接口已响应，但未返回有效内容（请检查模型名与接口地址）');
    return full;
  } catch (err) {
    if (timedOut) throw new Error('生成超时，请检查网络或稍后重试');
    throw err;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}
