// SQLite 文件载体：数据库就是一个真实的 .db 文件，全端统一读写 SQLite 文件字节
//   Tauri（桌面 / 安卓 App）：应用数据目录 uw-assistant.db
//   Electron（Windows EXE）  ：userData/uw-assistant.db
//   浏览器（Web）            ：OPFS 私有文件系统 uw-assistant.db
// 说明：本项目只有 SQLite 一种数据形态——不使用 IndexedDB，也不使用 localStorage 存应用数据
//      （界面偏好如侧边栏折叠、列显隐等同样写进 SQLite settings 表，见 src/lib/prefs.ts）
// EXPORTS: DB_FILE_NAME, BAK_FILE_NAME, loadPersistedDb, loadPersistedDbDetailed, savePersistedDb,
//          clearPersistedDb, dbFilePath, SQLITE_MAGIC, LoadDbStatus, LoadDbResult,
//          saveNamedDb, loadNamedDb, deleteNamedDb, namedDbPath
import { detectRuntime, electronApi, tauriInvoke } from '@/lib/platform';

export const DB_FILE_NAME = 'uw-assistant.db';
/**
 * 恢复前的自动备份（S4）：覆盖当前库之前先把原库另存一份，恢复完发现不对可以一键回滚。
 * 命名与主库同源（`uw-assistant` 前缀），三端都在同一个目录里，方便用户自己去找。
 */
export const BAK_FILE_NAME = 'uw-assistant.db.bak';

/** SQLite 文件头，用于校验备份文件是否合法 */
export const SQLITE_MAGIC = 'SQLite format 3\u0000';

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

// ── Tauri：应用数据目录 ────────────────────────────────────────────────
async function tauriLoad(): Promise<Uint8Array | null> {
  const b64 = await tauriInvoke<string | null>('db_read');
  return b64 ? base64ToBytes(b64) : null;
}

async function tauriSave(bytes: Uint8Array): Promise<void> {
  await tauriInvoke('db_write', { data: bytesToBase64(bytes) });
}

async function tauriClear(): Promise<void> {
  await tauriInvoke('db_delete');
}

async function tauriPath(): Promise<string> {
  return tauriInvoke<string>('db_path_str');
}

// ── 具名副本（恢复前的 .bak） ──────────────────────────────────────────
// 复用主库那套 IPC，只是多带一个文件名；文件名在 Rust / 主进程侧做白名单校验，
// 不接受路径分隔符，避免被拼成任意写盘。
async function tauriSaveNamed(name: string, bytes: Uint8Array): Promise<void> {
  await tauriInvoke('db_named_write', { name, data: bytesToBase64(bytes) });
}

async function tauriLoadNamed(name: string): Promise<Uint8Array | null> {
  const b64 = await tauriInvoke<string | null>('db_named_read', { name });
  return b64 ? base64ToBytes(b64) : null;
}

async function tauriDeleteNamed(name: string): Promise<void> {
  await tauriInvoke('db_named_delete', { name });
}

async function tauriPathNamed(name: string): Promise<string> {
  return tauriInvoke<string>('db_named_path', { name });
}

// ── Electron：userData 目录 ────────────────────────────────────────────
async function electronLoad(): Promise<Uint8Array | null> {
  const buf = await electronApi().readDb();
  return buf ? new Uint8Array(buf) : null;
}

async function electronSave(bytes: Uint8Array): Promise<void> {
  await electronApi().writeDb(bytes);
}

async function electronClear(): Promise<void> {
  await electronApi().deleteDb();
}

async function electronPath(): Promise<string> {
  return electronApi().dbPath();
}

async function electronSaveNamed(name: string, bytes: Uint8Array): Promise<void> {
  const api = electronApi();
  // 老版本壳层没有具名接口（electronDB 未升级）→ 直接抛错，由调用方降级为「不生成 .bak」
  if (typeof api.writeNamedDb !== 'function') throw new Error('当前壳层不支持生成备份副本');
  await api.writeNamedDb(name, new Uint8Array(bytes));
}

async function electronLoadNamed(name: string): Promise<Uint8Array | null> {
  const api = electronApi();
  if (typeof api.readNamedDb !== 'function') return null;
  const buf = await api.readNamedDb(name);
  return buf ? new Uint8Array(buf) : null;
}

async function electronDeleteNamed(name: string): Promise<void> {
  const api = electronApi();
  if (typeof api.deleteNamedDb !== 'function') return;
  await api.deleteNamedDb(name);
}

async function electronPathNamed(name: string): Promise<string> {
  const api = electronApi();
  if (typeof api.namedDbPath !== 'function') return '';
  return api.namedDbPath(name);
}

// ── 浏览器：OPFS 私有文件系统 ──────────────────────────────────────────
// ⚠️ OPFS 在个别环境会「挂着不返回」（上一次崩溃留下的文件锁未释放、存储被占用等），
//    而启动流程是 await 它的——一挂住就永远停在加载页、整个应用打不开。
//    所以每一步都加超时上限：超时就当作本次不可用，让应用照常打开（退化为不落盘的内存库）
const OPFS_TIMEOUT_MS = 4000;

function withTimeout<T>(p: Promise<T>, tag: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${tag} 超时（${OPFS_TIMEOUT_MS}ms）`)),
      OPFS_TIMEOUT_MS,
    );
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

function hasOpfs(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}

async function opfsHandle(create: boolean): Promise<FileSystemFileHandle> {
  const root = await withTimeout(navigator.storage.getDirectory(), 'OPFS 打开根目录');
  return withTimeout(root.getFileHandle(DB_FILE_NAME, { create }), 'OPFS 获取文件句柄');
}

async function webLoad(): Promise<Uint8Array | null> {
  if (!hasOpfs()) return null;
  const handle = await opfsHandle(true);
  const file = await withTimeout(handle.getFile(), 'OPFS 读取文件');
  if (file.size === 0) return null;
  return new Uint8Array(await file.arrayBuffer());
}

async function webSave(bytes: Uint8Array): Promise<void> {
  if (!hasOpfs()) throw new Error('当前浏览器不支持 OPFS，无法保存数据库文件');
  const handle = await opfsHandle(true);
  const writable = await withTimeout(handle.createWritable(), 'OPFS 创建写入流');
  try {
    // 拷贝一份再写：OPFS 写入要求 ArrayBuffer 视图（避免 SharedArrayBuffer 类型不兼容）
    await writable.write(new Uint8Array(bytes));
    await writable.close();
  } catch (e) {
    await writable.abort().catch(() => undefined);
    throw e;
  }
}

async function webClear(): Promise<void> {
  if (!hasOpfs()) return;
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(DB_FILE_NAME).catch(() => undefined);
}

async function webPath(): Promise<string> {
  return `浏览器私有文件系统（OPFS）/${DB_FILE_NAME}`;
}

async function webSaveNamed(name: string, bytes: Uint8Array): Promise<void> {
  if (!hasOpfs()) throw new Error('当前浏览器不支持 OPFS，无法生成备份副本');
  const root = await withTimeout(navigator.storage.getDirectory(), 'OPFS 打开根目录');
  const handle = await withTimeout(root.getFileHandle(name, { create: true }), 'OPFS 获取副本句柄');
  const writable = await withTimeout(handle.createWritable(), 'OPFS 创建写入流');
  try {
    await writable.write(new Uint8Array(bytes));
    await writable.close();
  } catch (e) {
    await writable.abort().catch(() => undefined);
    throw e;
  }
}

async function webLoadNamed(name: string): Promise<Uint8Array | null> {
  if (!hasOpfs()) return null;
  const root = await withTimeout(navigator.storage.getDirectory(), 'OPFS 打开根目录');
  let handle: FileSystemFileHandle;
  try {
    handle = await withTimeout(root.getFileHandle(name, { create: false }), 'OPFS 获取副本句柄');
  } catch {
    return null;
  }
  const file = await withTimeout(handle.getFile(), 'OPFS 读取副本');
  if (file.size === 0) return null;
  return new Uint8Array(await file.arrayBuffer());
}

async function webDeleteNamed(name: string): Promise<void> {
  if (!hasOpfs()) return;
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(name).catch(() => undefined);
}

async function webPathNamed(name: string): Promise<string> {
  return `浏览器私有文件系统（OPFS）/${name}`;
}

// ── 统一入口 ──────────────────────────────────────────────────────────
/**
 * 读库结果的状态。**区分「没有文件」和「读失败/文件坏了」是本次改造的关键**：
 * 此前两者都返回 null，上层于是建一个空库，用户一有写入就整库落盘 —— 原文件被静默覆盖，
 * 一次权限异常就丢全部数据。现在 error/corrupt 会让上层进入保护模式（见 lib/persistGuard.ts）。
 */
export type LoadDbStatus = 'ok' | 'empty' | 'error' | 'corrupt';

export interface LoadDbResult {
  bytes: Uint8Array | null;
  status: LoadDbStatus;
  error?: string;
}

/** 校验文件头是不是 SQLite（魔数不对说明文件被截断 / 被别的程序写过） */
function looksLikeSqlite(bytes: Uint8Array): boolean {
  if (bytes.length < SQLITE_MAGIC.length) return false;
  for (let i = 0; i < SQLITE_MAGIC.length; i += 1) {
    if (bytes[i] !== SQLITE_MAGIC.charCodeAt(i)) return false;
  }
  return true;
}

export async function loadPersistedDbDetailed(): Promise<LoadDbResult> {
  let bytes: Uint8Array | null = null;
  try {
    switch (detectRuntime()) {
      case 'tauri':
        bytes = await tauriLoad();
        break;
      case 'electron':
        bytes = await electronLoad();
        break;
      default:
        bytes = await webLoad();
    }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.warn('[db] 读取 SQLite 文件失败，进入保护模式（不覆盖原文件）：', e);
    return { bytes: null, status: 'error', error };
  }
  if (!bytes || bytes.length === 0) return { bytes: null, status: 'empty' };
  if (!looksLikeSqlite(bytes)) {
    return { bytes: null, status: 'corrupt', error: '数据库文件不是合法的 SQLite 文件（文件头校验失败）' };
  }
  return { bytes, status: 'ok' };
}

/** 兼容旧签名：只关心字节（无字节 = 空库）。**新代码一律用 loadPersistedDbDetailed** */
export async function loadPersistedDb(): Promise<Uint8Array | null> {
  return (await loadPersistedDbDetailed()).bytes;
}

export async function savePersistedDb(bytes: Uint8Array): Promise<void> {
  switch (detectRuntime()) {
    case 'tauri':
      await tauriSave(bytes);
      return;
    case 'electron':
      await electronSave(bytes);
      return;
    default:
      await webSave(bytes);
  }
}

export async function clearPersistedDb(): Promise<void> {
  switch (detectRuntime()) {
    case 'tauri':
      await tauriClear();
      return;
    case 'electron':
      await electronClear();
      return;
    default:
      await webClear();
  }
}

/**
 * 具名副本写盘（恢复前的 `.bak`）。
 * ⚠️ 失败不要中断主流程：`.bak` 是保险丝，写不出来最多是没有回滚点，不能因此不让恢复。
 */
export async function saveNamedDb(name: string, bytes: Uint8Array): Promise<void> {
  switch (detectRuntime()) {
    case 'tauri':
      await tauriSaveNamed(name, bytes);
      return;
    case 'electron':
      await electronSaveNamed(name, bytes);
      return;
    default:
      await webSaveNamed(name, bytes);
  }
}

export async function loadNamedDb(name: string): Promise<Uint8Array | null> {
  switch (detectRuntime()) {
    case 'tauri':
      return tauriLoadNamed(name);
    case 'electron':
      return electronLoadNamed(name);
    default:
      return webLoadNamed(name);
  }
}

export async function deleteNamedDb(name: string): Promise<void> {
  switch (detectRuntime()) {
    case 'tauri':
      await tauriDeleteNamed(name);
      return;
    case 'electron':
      await electronDeleteNamed(name);
      return;
    default:
      await webDeleteNamed(name);
  }
}

export async function namedDbPath(name: string): Promise<string> {
  try {
    switch (detectRuntime()) {
      case 'tauri':
        return await tauriPathNamed(name);
      case 'electron':
        return await electronPathNamed(name);
      default:
        return await webPathNamed(name);
    }
  } catch {
    return '';
  }
}

/** 数据库文件所在位置（设置页展示用） */
export async function dbFilePath(): Promise<string> {
  try {
    switch (detectRuntime()) {
      case 'tauri':
        return await tauriPath();
      case 'electron':
        return await electronPath();
      default:
        return await webPath();
    }
  } catch {
    return '未知';
  }
}
