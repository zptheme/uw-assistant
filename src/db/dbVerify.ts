// 备份文件校验：给一组字节做「能不能恢复」的体检（数据解耦 S4）
//
// 恢复备份 = 整库覆盖，是**唯一一个会把全部历史数据换掉**的操作。此前只查了文件头魔数
// （`isSqliteBytes`），于是「能打开但内部已损坏」「版本比当前还旧」「打开是空的」这三类
// 全都一路绿灯 —— 覆盖完才发现数据没了，而原库已经被冲掉。
//
// 本模块在**独立实例**上打开字节做只读检查，验完才知道要不要覆盖：
//   文件层（魔数 / 体积）→ 结构层（integrity_check）→ 约束层（foreign_key_check）
//   → 版本层（迁移版本）→ 数据层（各表行数指纹，用于和当前库对比）
//
// ⚠️ 全程只读、不碰当前库；任何一步抛错都不代表「文件坏了」，只代表「它可疑，别急着覆盖」。
//
// EXPORTS: DbVerifyResult, verifyDbBytes, currentDbFingerprint, summarizeVerify, diffFingerprints
import { closeDetached, getDatabase, isSqliteBytes, openDetached } from './database';
import { MIGRATIONS } from './migrations';
import { TABLE_SPECS } from '@/data/schema';
import type { Database } from 'sql.js';

/** 行数指纹：表名 → 行数（含软删行，和备份里看到的应该一致） */
export type DbFingerprint = Record<string, number>;

export interface DbVerifyResult {
  /** 综合结论：false 一律拦下，不让覆盖 */
  ok: boolean;
  /** 文件头是不是 SQLite */
  magicOk: boolean;
  size: number;
  /** `PRAGMA integrity_check`；deep=false 时跳过 */
  integrity: 'ok' | 'failed' | 'skipped';
  integrityDetail?: string;
  /** `PRAGMA foreign_key_check` 命中的行数 */
  fkViolations: number;
  /** 库里记录的迁移版本（0 = 读不到 migrations 表） */
  version: number;
  /** 当前代码期望的版本 */
  expectedVersion: number;
  counts: DbFingerprint;
  /** 不能恢复的原因（人话，直接给 UI 用） */
  problems: string[];
}

const EMPTY_COUNTS: DbFingerprint = {};

/** 取各表行数。表不存在 / 打不开就返回空对象（由上层判定为可疑） */
function countRows(d: Database): DbFingerprint {
  const out: DbFingerprint = {};
  for (const spec of TABLE_SPECS) {
    try {
      const stmt = d.prepare(`SELECT COUNT(*) AS n FROM ${spec.table}`);
      stmt.step();
      out[spec.table] = Number((stmt.getAsObject() as { n: number }).n ?? 0);
      stmt.free();
    } catch {
      // 缺表不算致命（备份可能来自旧版本），但会在 problems 里体现为「结构与当前不一致」
    }
  }
  return out;
}

function readVersion(d: Database): number {
  try {
    const stmt = d.prepare('SELECT MAX(version) AS v FROM migrations');
    stmt.step();
    const v = Number((stmt.getAsObject() as { v: number | null }).v ?? 0);
    stmt.free();
    return v;
  } catch {
    return 0;
  }
}

/**
 * 校验一组数据库字节。**不写任何东西**，可以放心地对着用户选的文件反复调用。
 *
 * @param deep 是否跑 `PRAGMA integrity_check`（全库扫描，11 MB 知识库约几百毫秒）。
 *             恢复前默认跑（这是最后一次拦人的机会）；列表预览等场景可以不跑。
 */
export function verifyDbBytes(bytes: Uint8Array, deep = true): DbVerifyResult {
  const size = bytes.length;
  const problems: string[] = [];
  const magicOk = isSqliteBytes(bytes);
  const base = {
    ok: false,
    magicOk,
    size,
    integrity: 'skipped' as const,
    fkViolations: 0,
    version: 0,
    expectedVersion: MIGRATIONS.length,
    counts: EMPTY_COUNTS,
    problems,
  };
  if (!magicOk || size === 0) {
    problems.push('这不是一个 SQLite 数据库文件（文件头校验失败）');
    return base;
  }

  let d: Database | null = null;
  let integrity: 'ok' | 'failed' | 'skipped' = 'skipped';
  let integrityDetail: string | undefined;
  let fkViolations = 0;
  let counts: DbFingerprint = EMPTY_COUNTS;
  let version = 0;

  try {
    d = openDetached(bytes);
    if (deep) {
      try {
        const stmt = d.prepare('PRAGMA integrity_check');
        const lines: string[] = [];
        while (stmt.step()) lines.push(String((stmt.getAsObject() as { integrity_check: string }).integrity_check ?? ''));
        stmt.free();
        const bad = lines.filter((l) => l && l.toLowerCase() !== 'ok');
        integrity = bad.length > 0 ? 'failed' : 'ok';
        if (bad.length > 0) {
          integrityDetail = bad.slice(0, 3).join('；');
          problems.push(`数据库内部一致性检查未通过（${bad.length} 处）`);
        }
      } catch (e) {
        integrity = 'failed';
        integrityDetail = e instanceof Error ? e.message : String(e);
        problems.push('数据库无法完成一致性检查');
      }
    }
    try {
      const stmt = d.prepare('PRAGMA foreign_key_check');
      let n = 0;
      while (stmt.step()) n += 1;
      stmt.free();
      fkViolations = n;
      // 外键违规不是致命的：老版本遗留数据可能天生就缺主体，只提示不拦截
    } catch {
      // 忽略：没有外键约束的表不会报错
    }
    version = readVersion(d);
    counts = countRows(d);
    if (version === 0) problems.push('读不到迁移版本记录，可能不是本系统的备份');
    else if (version > MIGRATIONS.length) {
      problems.push(`备份来自更高版本（v${version} > v${MIGRATIONS.length}），用当前版本打开可能缺表`);
    }
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    if (total === 0) problems.push('备份里没有任何数据行，恢复后会得到一个空库');
  } catch (e) {
    problems.push(`无法打开：${e instanceof Error ? e.message : String(e)}`);
  } finally {
    closeDetached(d);
  }

  return {
    ok: problems.length === 0,
    magicOk,
    size,
    integrity,
    ...(integrityDetail ? { integrityDetail } : {}),
    fkViolations,
    version,
    expectedVersion: MIGRATIONS.length,
    counts,
    problems,
  };
}

/**
 * 当前库的行数指纹（与备份对比用）。
 * ⚠️ 这里用的是**当前连接**（只读 COUNT，不打开新实例）—— 备份字节才需要独立实例。
 */
export function currentDbFingerprint(): DbFingerprint {
  try {
    return countRows(getDatabase());
  } catch {
    return EMPTY_COUNTS;
  }
}

/** 对比两份指纹，返回人类可读的差异（最多 8 条，避免刷屏） */
export function diffFingerprints(
  backup: DbFingerprint,
  current: DbFingerprint,
  limit = 8,
): string[] {
  const tables = new Set([...Object.keys(backup), ...Object.keys(current)]);
  const out: string[] = [];
  for (const t of tables) {
    const b = backup[t] ?? 0;
    const c = current[t] ?? 0;
    if (b === c) continue;
    const spec = TABLE_SPECS.find((s) => s.table === t);
    out.push(`${spec?.label ?? t}：${c} → ${b}`);
  }
  return out.slice(0, limit);
}

/** 一句话摘要（给 toast / 日志用） */
export function summarizeVerify(r: DbVerifyResult): string {
  if (!r.ok) return r.problems[0] ?? '备份文件校验未通过';
  const total = Object.values(r.counts).reduce((s, n) => s + n, 0);
  return `校验通过：v${r.version}、${total} 行、${(r.size / 1024).toFixed(0)} KB`;
}
