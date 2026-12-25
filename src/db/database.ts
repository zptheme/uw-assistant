// SQLite 访问封装：sql.js（SQLite WASM 引擎）+ 真实 .db 文件持久化，页面不直接接触 SQL
// 数据库文件由 src/db/persist.ts 统一承载：Tauri 应用数据目录 / Electron userData / 浏览器 OPFS
//
// ⚠️ 落盘三条铁律（2026-10-09 定稿，勿回退）：
//   1. **并发不丢弃**：上一轮还在飞时，新的落盘请求只排队，绝不 `if (saving) return` 静默丢掉
//      （此前防抖定时器已经消费掉了那一次，最后一次写入可能永远不落盘）。
//   2. **最长延迟 2s**：防抖 500ms 之外再加一个「距首次改动不超过 2s」的上限，把崩溃丢数据的
//      窗口从「不确定」压到 ≤2s。
//   3. **保护模式禁止覆盖**：读库失败或文件头不合法时建内存空库、拒绝写盘 —— 绝不让空库覆盖真库。
//
// EXPORTS: initDatabase, isDbReady, getDatabase, openDetached, queryAll, runSql, runInTransaction,
//          persistNow, flushPersist, exportDbBytes, importDbBytes, isSqliteBytes, uid, nowIso,
//          getDbProtection, releaseDbProtection, inTransaction
import initSqlJs, { type Database, type SqlJsStatic, type BindParams } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { loadPersistedDbDetailed, savePersistedDb } from './persist';
import { runMigrations } from './migrations';
import { bootMark } from '@/lib/bootPerf';
import { setBootHint } from '@/lib/bootState';
import {
  markPersistDirty,
  markPersistFailed,
  markPersistSaving,
  markPersistSaved,
  setPersistProtection,
  clearPersistProtection,
} from '@/lib/persistGuard';

let SQL: SqlJsStatic | null = null;
let db: Database | null = null;
/** 初始化中的 in-flight Promise：入口与 Layout 会同时触发初始化，靠它去重（幂等） */
let opening: Promise<void> | null = null;

// ── 落盘调度 ──────────────────────────────────────────────────────────
const PERSIST_DEBOUNCE_MS = 500;
/** 距「最早一处未落盘改动」的最大容忍延迟；超过就无条件 flush（崩溃兜底） */
const PERSIST_MAX_DELAY_MS = 2000;
/** 落盘失败的重试退避（毫秒），共重试 3 次 */
const PERSIST_RETRY_DELAYS = [500, 1200, 3000];
/** 单轮 flush 内最多补跑的次数，防止极端情况下的空转 */
const MAX_FLUSH_ROUNDS = 5;

let dirty = false;
let firstDirtyAt = 0;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
/** 当前正在飞的落盘 Promise（并发请求靠它排队，而不是被丢弃） */
let savingPromise: Promise<void> | null = null;
/** 落盘期间又产生了新写入 → 本轮结束后补跑一次 */
let queued = false;
/** 非空 = 保护模式（读库失败 / 文件损坏）：拒绝一切写盘，避免覆盖原文件 */
let protectedReason: string | null = null;
/** 事务嵌套层数：>0 表示已在事务里（此时不再发 BEGIN） */
let txDepth = 0;

/** 生成唯一 ID */
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 当前 ISO 时间戳 */
export function nowIso(): string {
  return new Date().toISOString();
}

// ── 预置知识库快照 ────────────────────────────────────────────────────
// 首次安装不再在设备上逐条执行 14974 条 INSERT + 全量重写建议（真机首次要等近十秒）。
// 构建时把迁移完成后的空业务库导出并 gzip 成 public/db/knowledge-base.db.gz（约 1.6 MB，原库 14.5 MB）：
//   · 本机已有库（ok / error / corrupt）：完全不走快照，保护模式语义不变；
//   · 本机没有库（empty）：优先加载并解压快照，再照常跑 runMigrations（版本一致时全部跳过）；
//   · 快照缺失 / 解压不支持 / 校验不通过：静默回退到原来的逐条迁移路径，不影响可用性。
const SNAPSHOT_FILE = 'db/knowledge-base.db.gz';
const SNAPSHOT_VERSION = 10;
const EXPECTED_DISEASES = 14974;

function snapshotUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}${SNAPSHOT_FILE}`;
}

async function fetchBundledSnapshot(): Promise<Uint8Array | null> {
  try {
    if (typeof DecompressionStream === 'undefined') return null;
    const res = await fetch(snapshotUrl(), { cache: 'force-cache' });
    if (!res.ok || !res.body) return null;
    // 静态服务器若已按 Content-Encoding: gzip 透明解压，body 本身就是原始 SQLite 字节
    const alreadyDecoded = /gzip/i.test(res.headers.get('content-encoding') ?? '');
    const stream = alreadyDecoded ? res.body : res.body.pipeThrough(new DecompressionStream('gzip'));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    if (buf.length < 1024 * 1024 || !isSqliteBytes(buf)) return null;
    return buf;
  } catch (e) {
    console.warn('[db] 预置知识库快照加载失败，回退到逐条初始化：', e);
    return null;
  }
}

/** 快照必须包含完整知识库与足够新的迁移版本，否则宁可不使用 */
function snapshotUsable(candidate: Database): boolean {
  try {
    const c = candidate.exec('SELECT COUNT(*) FROM uw_diseases');
    const count = Number(c[0]?.values?.[0]?.[0] ?? 0);
    if (count < EXPECTED_DISEASES) return false;
    const v = candidate.exec('SELECT MAX(version) FROM migrations');
    const maxVersion = Number(v[0]?.values?.[0]?.[0] ?? 0);
    return maxVersion >= SNAPSHOT_VERSION;
  } catch {
    return false;
  }
}

/**
 * 打开本地数据库（幂等，可并发调用）。
 * ⚠️ 应用入口会**先于 React 渲染**调用它：读 WASM 引擎、读库文件、跑迁移这些事跟首屏渲染
 *    没有依赖关系，早一步启动就能与模块加载/首屏渲染重叠，用户少等一截。
 *    Layout 挂载后还会再调一次（幂等返回同一个 Promise），不会重复读库。
 */
export async function initDatabase(): Promise<void> {
  if (db) return;
  if (opening) return opening;
  opening = (async () => {
    bootMark('db:init-start');
    // 冷启动加速：WASM 引擎编译与读库文件互不依赖，并行启动，耗时取两者较大值而不是相加
    const wasmPromise = SQL
      ? null
      : initSqlJs({ locateFile: () => wasmUrl });
    // ⚠️ 读库失败 ≠ 没有库。此前两者都当空库处理，用户一写入就把原文件覆盖了 —— 一次权限
    //    异常/OPFS 超时就等于毁库。现在 error/corrupt 直接进保护模式：内存里照常建空库让应用
    //    可用，但**拒绝写盘**（persistNow 会拦），原文件原封不动，界面给出明确提示。
    const loadedPromise = loadPersistedDbDetailed();
    const loaded = await loadedPromise;
    bootMark('db:read-file');
    if (wasmPromise) {
      SQL = await wasmPromise;
      bootMark('db:wasm');
    }
    if (loaded.status === 'error' || loaded.status === 'corrupt') {
      protectedReason = loaded.error ?? '读取数据库文件失败';
      setPersistProtection(protectedReason);
      console.error('[db] 进入保护模式：', protectedReason);
    }
    let baseBytes = loaded.bytes;
    let usedSnapshot = false;
    if (loaded.status === 'empty') {
      // 全新安装：先提示，再尝试加载预置知识库快照（几百毫秒）；快照不可用时回退到逐条迁移
      setBootHint('首次初始化知识库…');
      const snap = await fetchBundledSnapshot();
      if (snap) {
        const candidate = new SQL.Database(snap);
        const ok = snapshotUsable(candidate);
        candidate.close();
        if (ok) {
          baseBytes = snap;
          usedSnapshot = true;
        }
      }
    }
    db = baseBytes && baseBytes.length > 0 ? new SQL.Database(baseBytes) : new SQL.Database();
    if (usedSnapshot) bootMark('db:snapshot');
    const migrated = await runMigrations(db);
    bootMark('db:migrate');
    // ⚠️ 只有「本次真的跑了迁移」才立刻整库导出写盘。
    //    此前是无条件写：每次打开应用都要 export 整个库（含 14974 行核保库，数 MB）+ base64 编码 + 落盘，
    //    哪怕一个字节都没改 —— 纯净启动路径上白付上百毫秒。
    //    其余写入（建库初始化 / 内容包投递）本来就由 schedulePersist 的防抖落盘兜底，不会丢。
    if (migrated) {
      try {
        await persistNow();
      } catch (e) {
        console.warn('[db] 初始化后的首次保存失败，本次以内存库继续：', e);
      }
    }
    bootMark('db:persist');
    // 开发模式：启动后异步自检一遍「schema 声明 vs 库结构」。惰性 import 是为了不把它
    // 拉进启动模块图，生产环境整段不打包（import.meta.env.DEV 是编译期常量）。
    if (import.meta.env.DEV) {
      void import('./schemaCheck')
        .then((m) => m.warnSchemaDiff())
        .catch((e) => console.warn('[db] 结构自检跳过：', e));
    }
    // 启动完整性自检（S4）：同样是惰性 import + idle 时机 —— 它依赖 prefs（写 SQLite），
    // 静态引入会形成 database → prefs → repositories → database 的环；
    // 放在首屏渲染之后跑，也不抢首屏的那点时间。异常只记录，不打断启动。
    scheduleStartupCheck();
  })();
  try {
    await opening;
  } finally {
    opening = null;
    setBootHint('');
  }
}

export function isDbReady(): boolean {
  return db !== null;
}

/**
 * 首屏之后再跑启动自检：用双 rAF + 一段静默期，避免和首屏渲染抢主线程
 * （与知识库预热同一套时机策略，见 lib/preheat.ts）。
 */
function scheduleStartupCheck(): void {
  const run = (): void => {
    void import('./startupCheck')
      .then((m) => {
        const r = m.runStartupCheck();
        if (!r.ok) console.warn('[db] 启动完整性自检发现问题：', r.problems);
      })
      .catch((e) => console.warn('[db] 启动自检跳过：', e));
  };
  if (typeof requestAnimationFrame !== 'function') {
    setTimeout(run, 1200);
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(run, 1200)));
}

export function getDatabase(): Database {
  if (!db) throw new Error('数据库尚未初始化');
  return db;
}

/**
 * 打开一个**与当前库互不影响**的独立实例（校验备份文件时用）。
 *
 * ⚠️ 直接 `new SQL.Database(bytes)` 去验备份会污染当前库：sql.js 的一个实例就是一个完整连接，
 *    用备份覆盖进去等于「静默恢复了一次」。这里只给字节 → 实例，调用方用完必须 `closeDetached`。
 */
export function openDetached(bytes: Uint8Array): Database {
  if (!SQL) throw new Error('数据库引擎未初始化');
  return new SQL.Database(bytes);
}

/** 关闭 openDetached 打开的实例（不写盘、不影响当前库） */
export function closeDetached(d: Database | null): void {
  try {
    d?.close();
  } catch {
    // 备份文件本身损坏时 close 也可能抛错，这里只是回收资源，不该往外冒
  }
}

function toBindParams(params: unknown[]): BindParams {
  return params.map((p) => (p === undefined || p === null ? null : p)) as BindParams;
}

/** 查询多行，返回对象数组（列名保持 snake_case） */
export function queryAll<T>(sql: string, params: unknown[] = []): T[] {
  // 启动早期（Layout 挂载 → initDatabase 完成之间）theme 等 hook 会先读 settings：
  // 此时库还没打开，只读查询安全降级为空数组；ready 翻转后重渲染会读到真值。
  // 写入路径（runSql / runInTransaction）仍走 getDatabase()，未就绪照常抛错，绝不静默丢写。
  if (!db) return [];
  const d = getDatabase();
  const stmt = d.prepare(sql);
  try {
    stmt.bind(toBindParams(params));
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

/** 执行单条写入语句 */
export function runSql(sql: string, params: unknown[] = []): void {
  const d = getDatabase();
  const stmt = d.prepare(sql);
  try {
    stmt.bind(toBindParams(params));
    stmt.step();
  } finally {
    stmt.free();
  }
  schedulePersist();
}

/**
 * 事务内执行多个写入。
 *
 * ⚠️ 支持**嵌套**：第二次调用不再发 BEGIN（SQLite 不允许在事务里再开事务，会直接报
 *    `cannot start a transaction within a transaction`）。内层只跟着外层走 —— 外层一回滚，
 *    内层写的也一起没。这样「级联删除里再调批量导入」这类组合不会炸，语义也对：
 *    它们本来就该同生共死。
 */
export function runInTransaction<T>(fn: () => T): T {
  if (txDepth > 0) {
    return fn(); // 已在事务中：直接执行，提交与回滚交给最外层
  }
  const d = getDatabase();
  d.run('BEGIN TRANSACTION');
  txDepth += 1;
  let out: T;
  try {
    out = fn();
    d.run('COMMIT');
  } catch (e) {
    try {
      d.run('ROLLBACK');
    } catch {
      // 回滚本身失败说明连接已经不可用了，不覆盖原始错误
    }
    throw e;
  } finally {
    txDepth -= 1;
  }
  schedulePersist();
  return out;
}

/** 当前事务嵌套层数（0 = 不在事务里） */
export function inTransaction(): boolean {
  return txDepth > 0;
}

function clearPersistTimer(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}

/**
 * 防抖落盘：静默 500ms 就写，但**距最早一处改动不超过 2s 必写一次**。
 * 只做防抖的话，连续输入（每敲一个字都触发写入）会把落盘无限往后推，此时崩溃就全丢了。
 */
function schedulePersist(): void {
  markPersistDirty();
  if (protectedReason) return; // 保护模式：只标记状态，不排定时器
  const now = Date.now();
  if (!dirty) {
    dirty = true;
    firstDirtyAt = now;
  }
  clearPersistTimer();
  const elapsed = now - firstDirtyAt;
  const delay = Math.max(0, Math.min(PERSIST_DEBOUNCE_MS, PERSIST_MAX_DELAY_MS - elapsed));
  persistTimer = setTimeout(() => void persistNow(), delay);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** 退避重试：0.5s / 1.2s / 3s，共 3 次。仍失败才交给上层处理 */
async function saveWithRetry(bytes: Uint8Array): Promise<void> {
  let lastErr: unknown;
  for (let i = 0; i <= PERSIST_RETRY_DELAYS.length; i += 1) {
    try {
      await savePersistedDb(bytes);
      return;
    } catch (e) {
      lastErr = e;
      if (i < PERSIST_RETRY_DELAYS.length) await sleep(PERSIST_RETRY_DELAYS[i]);
    }
  }
  throw lastErr;
}

/** 写一次盘（不处理排队） */
async function saveOnce(strict: boolean): Promise<void> {
  markPersistSaving();
  try {
    const bytes = (db as Database).export();
    await saveWithRetry(bytes);
    dirty = false;
    firstDirtyAt = 0;
    markPersistSaved();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    markPersistFailed(msg);
    console.warn('[db] 保存数据库文件失败，本次改动仅存在于内存中：', e);
    if (strict) throw e;
  }
}

/** 落盘 + 把「落盘期间新产生的改动」一并补掉，避免排队的那一次又等下一个防抖周期 */
async function flushLoop(strict: boolean): Promise<void> {
  for (let round = 0; round < MAX_FLUSH_ROUNDS; round += 1) {
    queued = false;
    clearPersistTimer();
    await saveOnce(strict);
    if (!queued) return;
  }
}

/**
 * 立即把数据库写回 .db 文件。
 * @param strict true = 关键写入（退出 / 恢复备份）：失败要抛错，调用方据此拦下后续动作
 */
export async function persistNow(strict = false): Promise<void> {
  if (!db) return;
  if (protectedReason) {
    // 保护模式：用户的数据文件读不出来，此时写盘就是覆盖 —— 一律拒绝
    markPersistDirty();
    if (strict) throw new Error(`数据库处于保护模式，已拒绝写入磁盘：${protectedReason}`);
    return;
  }
  if (savingPromise) {
    // 上一轮还在飞：排队而不是丢弃（丢弃 = 这次改动可能永远不落盘）
    queued = true;
    await savingPromise;
    if (queued && !savingPromise) {
      queued = false;
      await persistNow(strict);
    }
    return;
  }
  const run = flushLoop(strict);
  savingPromise = run.finally(() => {
    savingPromise = null;
  });
  await savingPromise;
}

/** 退出 / 关窗前调用的别名：语义更明确（「等到真的写完」），等价于 persistNow(true) */
export function flushPersist(): Promise<void> {
  return persistNow(true);
}

/** 保护模式原因（null = 正常）。非空时所有落盘被拒，界面应给出醒目提示 */
export function getDbProtection(): string | null {
  return protectedReason;
}

/** 解除保护模式（用户用备份显式覆盖、或确认风险后继续）；解除后需自行触发一次落盘 */
export function releaseDbProtection(): void {
  if (!protectedReason) return;
  protectedReason = null;
  clearPersistProtection();
}

/** 导出数据库文件字节（SQLite 备份用） */
export function exportDbBytes(): Uint8Array {
  return getDatabase().export();
}

/** 校验字节是否为合法 SQLite 文件 */
export function isSqliteBytes(bytes: Uint8Array): boolean {
  const magic = 'SQLite format 3\u0000';
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (bytes[i] !== magic.charCodeAt(i)) return false;
  }
  return true;
}

/** 用 SQLite 备份文件整体覆盖当前库（恢复前需二次确认，随后重新加载页面） */
export async function importDbBytes(bytes: Uint8Array): Promise<void> {
  if (!SQL) throw new Error('数据库引擎未初始化');
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  // 恢复备份是**用户明确要求覆盖当前文件**的：保护模式到此为止，否则会永远写不进去
  if (protectedReason) releaseDbProtection();
  db = new SQL.Database(bytes);
  await runMigrations(db);
  await persistNow(true);
}
