// 启动耗时打点：把「打开应用要等多久」拆成可测量的阶段，只写 performance 时间线
//
// 为什么需要它：加载页停多久只能靠肉眼估，而「卡在 WASM 引擎」「卡在读库文件」
// 「卡在迁移 1.5 万条 INSERT」「卡在整表读入内存」这四件事的优化手段完全不同。
// 这里只登记时间点，不写任何 store 状态、不做任何副作用 —— 生产环境同样零成本。
// EXPORTS: bootMark, bootSpans, bootReport
const PREFIX = 'boot:';
const canMark = typeof performance !== 'undefined' && typeof performance.mark === 'function';

/** 登记一个启动时间点（同一名字重复打点会出现多条，取第一条更准，故调用方只打一次） */
export function bootMark(name: string): void {
  if (!canMark) return;
  try {
    performance.mark(PREFIX + name);
  } catch {
    // 老环境不支持 mark：忽略，不影响启动
  }
}

export interface BootSpan {
  /** 阶段名 */
  phase: string;
  /** 距页面诞生（timeOrigin）的毫秒数 */
  at: number;
  /** 距上一个阶段的毫秒数 */
  ms: number;
}

/** 按发生顺序返回各阶段耗时 */
export function bootSpans(): BootSpan[] {
  if (!canMark) return [];
  const marks = performance
    .getEntriesByType('mark')
    .filter((m) => m.name.startsWith(PREFIX))
    .sort((a, b) => a.startTime - b.startTime);
  return marks.map((m, i) => ({
    phase: m.name.slice(PREFIX.length),
    at: Math.round(m.startTime),
    ms: Math.round(m.startTime - (marks[i - 1]?.startTime ?? 0)),
  }));
}

/** 在控制台打印启动时间线（仅开发环境调用），便于持续盯住首屏等待 */
export function bootReport(): void {
  const spans = bootSpans();
  if (spans.length === 0) return;
  const total = spans[spans.length - 1].at;
  console.info(
    `[boot] 本地数据库就绪共 ${total} ms\n` +
      spans.map((s) => `  ${String(s.at).padStart(6)} ms  (+${String(s.ms).padStart(5)} ms)  ${s.phase}`).join('\n'),
  );
}
