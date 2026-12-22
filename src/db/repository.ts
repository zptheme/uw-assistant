// 通用仓储：基于列白名单的安全 CRUD，统一软删除与时间戳
// 契约（业务层应该依赖的那个接口）在 `ports.ts`，这里是 sql.js 实现。
// EXPORTS: Repository, createRepository
import type { IBase } from '@/data/types';
import { nowIso, queryAll, runInTransaction, runSql, uid } from './database';
import type { RepositoryPort } from './ports';

export interface Repository<T extends IBase> extends RepositoryPort<T> {
  /**
   * @deprecated 裸 SQL 出口会绕过列白名单与将来的事务/审计，别再新增调用。
   *   需要非 CRUD 的 SQL 请用 `sqlPort`（src/db/ports.ts）—— 它有唯一出入口。
   */
  raw<R>(sql: string, params?: unknown[]): R[];
}

const BASE_COLUMNS = ['id', 'created_at', 'updated_at', 'deleted_at'];

export function createRepository<T extends IBase>(table: string, columns: string[]): Repository<T> {
  const allColumns = [...new Set([...BASE_COLUMNS, ...columns])];

  function toRow(row: Record<string, unknown>): T {
    const out: Record<string, unknown> = {};
    for (const col of allColumns) out[col] = row[col];
    return out as T;
  }

  return {
    list(): T[] {
      return queryAll<T>(`SELECT * FROM ${table} WHERE deleted_at IS NULL ORDER BY updated_at DESC`);
    },
    listAll(): T[] {
      return queryAll<T>(`SELECT * FROM ${table} ORDER BY updated_at DESC`);
    },
    get(id: string): T | null {
      const rows = queryAll<T>(`SELECT * FROM ${table} WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      return rows[0] ?? null;
    },
    insert(row): T {
      const now = nowIso();
      const id = row.id ?? uid();
      const record = { ...row, id, created_at: now, updated_at: now, deleted_at: null } as unknown as Record<string, unknown>;
      const cols = allColumns.filter((c) => c in record);
      const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      runSql(sql, cols.map((c) => record[c]));
      return toRow(record);
    },
    update(id, patch) {
      const rec = patch as unknown as Record<string, unknown>;
      const cols = columns.filter((c) => c in rec);
      if (cols.length === 0) return;
      const setSql = [...cols, 'updated_at'].map((c) => `${c} = ?`).join(', ');
      runSql(`UPDATE ${table} SET ${setSql} WHERE id = ?`, [...cols.map((c) => rec[c]), nowIso(), id]);
    },
    softDelete(id) {
      runSql(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), id]);
    },
    restore(id) {
      runSql(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id = ?`, [nowIso(), id]);
    },
    hardDelete(id) {
      runSql(`DELETE FROM ${table} WHERE id = ?`, [id]);
    },
    count() {
      const rows = queryAll<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE deleted_at IS NULL`);
      return rows[0]?.n ?? 0;
    },
    where(field, value) {
      if (!columns.includes(field as string)) throw new Error(`字段 ${String(field)} 不在白名单中`);
      return queryAll<T>(`SELECT * FROM ${table} WHERE ${String(field)} = ? AND deleted_at IS NULL`, [value]);
    },
    raw: <R>(sql: string, params: unknown[] = []) => queryAll<R>(sql, params),
  };
}

/** 批量写入（用于导入、种子） */
export function bulkInsert<T extends IBase>(repo: Repository<T>, rows: Array<Omit<T, 'id' | 'created_at' | 'updated_at' | 'deleted_at'> & { id?: string }>): void {
  runInTransaction(() => {
    rows.forEach((r) => repo.insert(r));
  });
}
