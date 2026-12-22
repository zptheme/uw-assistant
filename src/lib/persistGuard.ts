// 落盘状态守卫：把「改动到底有没有写到磁盘」这件事从 database.ts 里暴露出来
//
// 背景（为什么需要它）：SQLite 库整个活在内存里，改动靠异步写文件落盘。此前落盘失败只是
// console.warn 一行，界面照常提示「已保存」，用户以为存了、磁盘上其实没有 —— 直到下次打开
// 才发现数据没了。守卫把状态集中到一个可订阅的快照上：数据层只负责上报，界面负责呈现。
//
// 状态机：clean（无未落盘改动）→ dirty（有改动待落盘）→ saving（正在写盘）→ clean / failed
//         blocked 是独立分支：读库失败或文件损坏时进入保护模式，**禁止落盘**（否则空库会覆盖原文件）。
//
// EXPORTS: PersistState, PersistStatus, getPersistStatus, subscribePersist, usePersistStatus,
//          markPersistDirty, markPersistSaving, markPersistSaved, markPersistFailed,
//          setPersistProtection, clearPersistProtection
export type PersistState = 'clean' | 'dirty' | 'saving' | 'failed' | 'blocked';

export interface PersistStatus {
  state: PersistState;
  /** 上次成功落盘的时间（ISO） */
  lastSavedAt: string | null;
  /** 上次落盘失败的原因 */
  lastError: string | null;
  /** 最早一处未落盘改动的时间（ISO） */
  dirtySince: string | null;
  saveCount: number;
  failCount: number;
  /** 非空 = 保护模式（拒绝写盘），值为进入保护模式的原因 */
  protection: string | null;
}

let status: PersistStatus = {
  state: 'clean',
  lastSavedAt: null,
  lastError: null,
  dirtySince: null,
  saveCount: 0,
  failCount: 0,
  protection: null,
};

type Listener = (s: PersistStatus) => void;
const listeners = new Set<Listener>();

function emit(patch: Partial<PersistStatus>): void {
  status = { ...status, ...patch };
  for (const l of listeners) l(status);
}

export function getPersistStatus(): PersistStatus {
  return status;
}

export function subscribePersist(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function markPersistDirty(): void {
  // 保护模式下保持 blocked：改动确实没落盘，但原因不是「写失败」，而是「刻意不写」
  if (status.protection) {
    if (status.state !== 'blocked') emit({ state: 'blocked' });
    return;
  }
  if (status.state === 'dirty' && status.dirtySince) return;
  emit({ state: 'dirty', dirtySince: status.dirtySince ?? new Date().toISOString() });
}

export function markPersistSaving(): void {
  if (status.protection) return;
  emit({ state: 'saving' });
}

export function markPersistSaved(): void {
  emit({
    state: 'clean',
    lastSavedAt: new Date().toISOString(),
    lastError: null,
    dirtySince: null,
    saveCount: status.saveCount + 1,
  });
}

export function markPersistFailed(error: string): void {
  emit({
    state: status.protection ? 'blocked' : 'failed',
    lastError: error,
    failCount: status.failCount + 1,
  });
}

/** 进入保护模式：读库失败 / 文件损坏时调用，此后的落盘请求全部被拒（不覆盖原文件） */
export function setPersistProtection(reason: string): void {
  emit({ protection: reason, state: 'blocked' });
}

/** 解除保护模式（用户用备份显式覆盖、或确认风险后继续）。返回后调用方需自行触发一次落盘 */
export function clearPersistProtection(): void {
  emit({ protection: null, state: 'dirty', dirtySince: new Date().toISOString() });
}

/** 测试/重置用：把守卫恢复到初始状态 */
export function resetPersistGuard(): void {
  status = {
    state: 'clean',
    lastSavedAt: null,
    lastError: null,
    dirtySince: null,
    saveCount: 0,
    failCount: 0,
    protection: null,
  };
  for (const l of listeners) l(status);
}
