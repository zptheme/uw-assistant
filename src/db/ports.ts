// 数据访问的**稳定契约**（数据解耦 S1）
//
// 为什么要有这一层：此前页面与服务直接依赖 `repos` —— 一个由 sql.js 实现的具体对象，
// 于是「换一个存储实现」「给某张表加审计」「给写入套事务」这类改动会顺着 import 一路
// 传到页面。契约层把「能干什么」和「怎么干」分开：
//
//   RepositoryPort<T>  ← 业务只认这个（增删改查 + 软删 / 恢复 / 计数）
//   SqlPort            ← 极少数非 CRUD 场景（清空表、按条件批量 UPDATE、取回读行）
//
// 实现仍由 `repository.ts` / `database.ts` 提供，`Repository<T> extends RepositoryPort<T>`
// 是编译期保证：实现一旦不满足契约，tsc 立刻报错，不用等到运行时才发现少个方法。
//
// ⚠️ 页面 / domain **不要** import `database.ts` 直接跑 SQL；需要裸 SQL 时用 `sqlPort`，
//    它有唯一的出入口，将来加审计、加事务、加权限都只改一处。
//
// EXPORTS: RepositoryPort, SqlPort, sqlPort
import type { IBase } from '@/data/types';
import { queryAll, runInTransaction, runSql } from './database';

/** 单表仓储契约：业务层唯一应该依赖的数据接口 */
export interface RepositoryPort<T extends IBase> {
  /** 未删除的行（按 updated_at 倒序） */
  list(): T[];
  /** 含已删除的行（回收站、体检用） */
  listAll(): T[];
  get(id: string): T | null;
  /** 新增；返回带 id 与时间戳的完整行 */
  insert(row: Omit<T, 'id' | 'created_at' | 'updated_at' | 'deleted_at'> & { id?: string }): T;
  update(id: string, patch: Partial<Omit<T, 'id' | 'created_at' | 'updated_at' | 'deleted_at'>>): void;
  softDelete(id: string): void;
  restore(id: string): void;
  hardDelete(id: string): void;
  count(): number;
  /** 按白名单列等值查询（列不在白名单里会抛错） */
  where<K extends keyof T>(field: K, value: unknown): T[];
}

/** 受控 SQL 出口：替代此前散落各处的 `repos.xxx.raw(...)` */
export interface SqlPort {
  query<R>(sql: string, params?: unknown[]): R[];
  run(sql: string, params?: unknown[]): void;
  /** 同步事务：sql.js 没有异步 IO，事务内只跑同步 SQL */
  transaction(fn: () => void): void;
}

export const sqlPort: SqlPort = {
  query: <R>(sql: string, params: unknown[] = []): R[] => queryAll<R>(sql, params),
  run: (sql: string, params: unknown[] = []): void => runSql(sql, params),
  transaction: (fn: () => void): void => runInTransaction(fn),
};
