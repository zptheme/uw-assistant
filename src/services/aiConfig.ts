// AI 模型配置的**落库**（数据解耦 S3：写入只走 services 层）
//
// 配置存在 settings 表（键 `ai_config`）。读写原本写在 domain/ai.ts 里，
// 那会让一个「算分 / 调接口」的纯领域模块依赖仓储 —— 现在触库的部分集中在这里，
// domain 只留服务商清单与 HTTP 调用。
//
// EXPORTS: getAiConfig, saveAiConfig, AI_CONFIG_EVENT
import { getSetting, setSetting } from '@/db/repositories';
import { migrateLegacy, type AiConfig, type ModelEntry } from '@/domain/ai';

/** 读取配置；读到旧格式（单 provider + models 数组）时迁移成 entries 并回写一次 */
export function getAiConfig(): AiConfig {
  const raw = getSetting<Record<string, unknown>>('ai_config', {});
  if (Array.isArray(raw.entries)) {
    return {
      entries: raw.entries as ModelEntry[],
      activeId: typeof raw.activeId === 'string' && raw.activeId ? raw.activeId : undefined,
    };
  }
  const migrated = migrateLegacy(raw);
  // 读路径不直接写库：本函数会在页面渲染期被调用（如 hasAiModel），同步写库会触发
  // 落盘状态订阅更新，React 报「渲染中更新了另一个组件」。真迁移才回写，且推到微任务里。
  if (Object.keys(raw).length > 0) {
    queueMicrotask(() => setSetting('ai_config', migrated));
  }
  return migrated;
}

/** 模型配置变更事件：设置页保存后让顶栏铃铛的「配置提醒」即时刷新，不用等路由切换 */
export const AI_CONFIG_EVENT = 'uw:ai-config';

export function saveAiConfig(cfg: AiConfig): void {
  setSetting('ai_config', cfg);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AI_CONFIG_EVENT));
}
