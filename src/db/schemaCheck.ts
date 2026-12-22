// 结构自检：schema 声明 vs 实际库结构（数据解耦 S1 的验收闸门）
//
// 列清单收进 `src/data/schema.ts` 之后，风险从「写错列白名单」变成「声明与迁移对不上」：
//   · 迁移加了列、schema 没登记 → 新列永远写不进去（insert/update 只认白名单）
//   · schema 写了库里没有的列 → UPDATE 语句直接报「no such column」
// 两者都不会在启动阶段报错，只有用户点到那张表的编辑页才炸。这个文件把它提前到启动时发现。
//
// EXPORTS: SchemaDiff, diffSchemaAgainstDb, warnSchemaDiff
import { queryAll } from './database';
import { TABLE_SPECS } from '@/data/schema';

/** 基列由仓储统一维护，不写进各表的 columns */
const BASE_COLUMNS = ['id', 'created_at', 'updated_at', 'deleted_at'];

export interface SchemaDiff {
  table: string;
  /** 库里有、声明里没有 —— 新列写不进去 */
  onlyInDb: string[];
  /** 声明里有、库里没有 —— 写入会报列不存在 */
  onlyInSchema: string[];
  /** 表根本不存在（迁移漏了建表） */
  missing?: boolean;
}

/** 逐表比对列集合（只读，不写库） */
export function diffSchemaAgainstDb(): SchemaDiff[] {
  const out: SchemaDiff[] = [];
  for (const spec of TABLE_SPECS) {
    let cols: string[];
    try {
      cols = queryAll<{ name: string }>(`PRAGMA table_info(${spec.table})`).map((r) => r.name);
    } catch {
      out.push({ table: spec.table, onlyInDb: [], onlyInSchema: [], missing: true });
      continue;
    }
    if (cols.length === 0) {
      out.push({ table: spec.table, onlyInDb: [], onlyInSchema: [], missing: true });
      continue;
    }
    const dbSet = new Set(cols);
    const declared = new Set([...BASE_COLUMNS, ...spec.columns]);
    const onlyInDb = cols.filter((c) => !declared.has(c));
    const onlyInSchema = [...declared].filter((c) => !dbSet.has(c));
    if (onlyInDb.length > 0 || onlyInSchema.length > 0) {
      out.push({ table: spec.table, onlyInDb, onlyInSchema });
    }
  }
  return out;
}

/** 开发模式下启动自检：不一致只在控制台告警，不打断启动 */
export function warnSchemaDiff(): SchemaDiff[] {
  const diffs = diffSchemaAgainstDb();
  if (diffs.length > 0) {
    console.warn(
      `[schema] ${diffs.length} 张表的声明与库结构不一致，请对齐 src/data/schema.ts：`,
      diffs,
    );
  }
  return diffs;
}
