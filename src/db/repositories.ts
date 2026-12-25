// 仓储层：31 → 7 张表的通用 CRUD 全部由 data/schema.ts 单源派生。
// 业务只依赖这里导出的 repos / getSetting / sqlPort，不直接碰 SQL。
// EXPORTS: repos, getSetting, setSetting, upsertSetting, clearByCategories, pruneOldLogs,
//          searchUwDiseases, uwDiseaseCategories, deleteCaseCascade, restoreCaseCascade,
//          findSimilarAssessedCases, dueFollowups, pendingFollowupCount
import { clearTables, columnsOf, type ClearCategory } from '@/data/schema';
import type {
  IAppSetting, IOperationLog, IUwAssessment, IUwCase, IUwCaseDoc, IUwDisease, IUwFollowup,
} from '@/data/types';
import { nowIso, persistNow, queryAll, runInTransaction, runSql, uid } from './database';
import { createRepository } from './repository';
import { sqlPort } from './ports';

export const repos = {
  cases: createRepository<IUwCase>('uw_cases', columnsOf('uw_cases')),
  docs: createRepository<IUwCaseDoc>('uw_case_docs', columnsOf('uw_case_docs')),
  assessments: createRepository<IUwAssessment>('uw_assessments', columnsOf('uw_assessments')),
  followups: createRepository<IUwFollowup>('uw_followups', columnsOf('uw_followups')),
  uwDiseases: createRepository<IUwDisease>('uw_diseases', columnsOf('uw_diseases')),
  logs: createRepository<IOperationLog>('logs', columnsOf('logs')),
  settings: createRepository<IAppSetting>('settings', columnsOf('settings')),
};

// ── settings 键值 ─────────────────────────────────────────────────────
export function getSetting<T>(key: string, fallback: T): T {
  const row = repos.settings.where('key', key)[0];
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

/** 写入设置项（DB 层 upsert：按 key 唯一约束插入或更新，软删行自动复活，杜绝 UNIQUE 竞态） */
export function upsertSetting(key: string, value: unknown): void {
  const now = nowIso();
  runSql(
    `INSERT INTO settings (id, key, value, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, NULL)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       deleted_at = NULL,
       updated_at = excluded.updated_at`,
    [uid(), key, JSON.stringify(value), now, now],
  );
}

export function setSetting(key: string, value: unknown): void {
  upsertSetting(key, value);
}

// ── 清空数据（口径由 data/schema.ts 的 clearCategory 单源派生）────────
export function clearByCategories(categories: ClearCategory[], hard: boolean): void {
  // 双重保险：内置核保知识库永不被清空（schema 已标 never，这里再兜底排除）
  const tables = clearTables(categories).filter((t) => t !== 'uw_diseases');
  if (tables.length === 0) return;
  runInTransaction(() => {
    for (const t of tables) {
      if (hard) runSql(`DELETE FROM ${t}`);
      else runSql(`UPDATE ${t} SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL`, [nowIso(), nowIso()]);
    }
  });
  persistNow();
}

// ── 操作日志 ──────────────────────────────────────────────────────────
export function logAction(action: string, detail: string): void {
  repos.logs.insert({ action, detail });
}

/** 清理 N 天前的操作日志（启动与设置页手动清理共用；返回清理条数） */
export function pruneOldLogs(days: number): number {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const before = repos.logs.count();
  runSql(`DELETE FROM logs WHERE created_at < ?`, [cutoff]);
  return before - repos.logs.count();
}

// ── 案例级联：删案例连带其病史资料与评估记录（软删 / 硬删 / 恢复三态对齐）──
function caseChildRows(caseId: string): { docs: string[]; assessments: string[]; followups: string[] } {
  return {
    docs: repos.docs.where('case_id', caseId).map((d) => d.id),
    assessments: repos.assessments.where('case_id', caseId).map((a) => a.id),
    followups: repos.followups.where('case_id', caseId).map((f) => f.id),
  };
}

export function deleteCaseCascade(caseId: string, hard: boolean): { docs: number; assessments: number; followups: number } {
  const rows = caseChildRows(caseId);
  runInTransaction(() => {
    if (hard) {
      for (const id of rows.docs) repos.docs.hardDelete(id);
      for (const id of rows.assessments) repos.assessments.hardDelete(id);
      for (const id of rows.followups) repos.followups.hardDelete(id);
      // 兜底：清单按软删态过滤，已软删的子行也要一并硬删干净
      runSql(`DELETE FROM uw_case_docs WHERE case_id = ?`, [caseId]);
      runSql(`DELETE FROM uw_assessments WHERE case_id = ?`, [caseId]);
      runSql(`DELETE FROM uw_followups WHERE case_id = ?`, [caseId]);
      repos.cases.hardDelete(caseId);
    } else {
      for (const id of rows.docs) repos.docs.softDelete(id);
      for (const id of rows.assessments) repos.assessments.softDelete(id);
      for (const id of rows.followups) repos.followups.softDelete(id);
      repos.cases.softDelete(caseId);
    }
  });
  return { docs: rows.docs.length, assessments: rows.assessments.length, followups: rows.followups.length };
}

export function restoreCaseCascade(caseId: string): void {
  const now = nowIso();
  runInTransaction(() => {
    runSql(`UPDATE uw_case_docs SET deleted_at = NULL, updated_at = ? WHERE case_id = ? AND deleted_at IS NOT NULL`, [now, caseId]);
    runSql(`UPDATE uw_assessments SET deleted_at = NULL, updated_at = ? WHERE case_id = ? AND deleted_at IS NOT NULL`, [now, caseId]);
    runSql(`UPDATE uw_followups SET deleted_at = NULL, updated_at = ? WHERE case_id = ? AND deleted_at IS NOT NULL`, [now, caseId]);
    repos.cases.restore(caseId);
  });
}

// ── 核保知识库检索（评估与知识库页共用）───────────────────────────────
export function searchUwDiseases(keyword: string, limit = 8): IUwDisease[] {
  const kw = keyword.trim();
  if (!kw) {
    // 无关键词：先给常见病（hot 降序）
    return queryAll<IUwDisease>(
      `SELECT * FROM uw_diseases WHERE deleted_at IS NULL AND hot > 0
       ORDER BY hot DESC, name ASC LIMIT ?`, [limit]);
  }
  // 有关键词：名称精确前缀 > 名称包含 > 摘要/建议包含，三级加权排序
  return queryAll<IUwDisease>(
    `SELECT *, CASE
       WHEN name = ? THEN 0
       WHEN name LIKE ? THEN 1
       WHEN summary LIKE ? OR advice LIKE ? THEN 2
       ELSE 3
     END AS rank
     FROM uw_diseases
     WHERE deleted_at IS NULL AND (name LIKE ? OR summary LIKE ? OR advice LIKE ?)
     ORDER BY rank ASC, hot DESC, name ASC
     LIMIT ?`,
    [kw, `${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`, limit]);
}

/**
 * 知识库输入联想：只按病名匹配（命中名称优先于摘要/建议），最多 6 条。
 * 「乳腺结节 3 级」这类带分级/空格的长输入，取第一个词去匹配病名，联想更聚焦。
 */
export function suggestUwDiseases(keyword: string, limit = 6): IUwDisease[] {
  const raw = keyword.trim();
  if (!raw) return [];
  const head = raw.split(/[\s，,、]+/).find(Boolean) ?? raw;
  const likeHead = `%${head}%`;
  const likeRaw = `%${raw}%`;
  return queryAll<IUwDisease>(
    `SELECT * FROM uw_diseases
     WHERE deleted_at IS NULL AND name LIKE ?
     ORDER BY CASE
       WHEN name = ? THEN 0
       WHEN name LIKE ? THEN 1
       WHEN name LIKE ? THEN 2
       ELSE 3
     END, hot DESC, length(name) ASC, name ASC
     LIMIT ?`,
    [likeHead, raw, `${head}%`, likeRaw, limit]);
}

/** 知识库全部分类与条数（分类条数是库的属性，数字千分位由 UI 格式化） */
export function uwDiseaseCategories(): { name: string; count: number }[] {
  return sqlPort.query<{ name: string; count: number }>(
    `SELECT category AS name, COUNT(*) AS count FROM uw_diseases WHERE deleted_at IS NULL
     GROUP BY category ORDER BY count DESC`);
}

/** 按 id 集合回取知识库条目（评估证据展开用） */
export function uwDiseasesByIds(ids: string[]): IUwDisease[] {
  if (ids.length === 0) return [];
  const ph = ids.map(() => '?').join(',');
  return queryAll<IUwDisease>(
    `SELECT * FROM uw_diseases WHERE deleted_at IS NULL AND id IN (${ph})`, ids);
}

/** 分页版知识库检索（知识库页 / 评估页详细模式共用） */
export function pageUwDiseases(kw: string, category: string, page: number, pageSize: number): { rows: IUwDisease[]; total: number } {
  const where: string[] = ['deleted_at IS NULL'];
  const params: unknown[] = [];
  if (category) { where.push('category = ?'); params.push(category); }
  if (kw) { where.push('(name LIKE ? OR summary LIKE ? OR advice LIKE ?)'); params.push(`%${kw}%`, `%${kw}%`, `%${kw}%`); }
  const w = where.join(' AND ');
  const total = (sqlPort.query<{ n: number }>(`SELECT COUNT(*) AS n FROM uw_diseases WHERE ${w}`, params)[0]?.n) ?? 0;
  const rows = queryAll<IUwDisease>(
    `SELECT * FROM uw_diseases WHERE ${w} ORDER BY hot DESC, name ASC LIMIT ? OFFSET ?`,
    [...params, pageSize, page * pageSize]);
  return { rows, total };
}

/**
 * 相似历史案例的候选集：已评估案例 + 各自最新结论（跨表 JOIN，一案例只取一条最新评估）。
 * 排序 / 打分交给 domain/similarCases.rankSimilarCases（纯函数），这里只负责取数。
 * excludeCaseId 排除当前案例自身；limit 是候选上限（打分后再截 top N）。
 */
export function findSimilarAssessedCases(excludeCaseId: string, limit = 40) {
  return sqlPort.query<{
    id: string; case_id: string; applicant_name: string; disease_name: string;
    disease_category: string; apply_product: string; conclusion: string;
    summary: string; created_at: string;
  }>(
    `SELECT a.id, a.case_id, c.applicant_name, c.disease_name, c.disease_category,
            c.apply_product, a.conclusion, a.summary, a.created_at
     FROM uw_assessments a
     JOIN uw_cases c ON c.id = a.case_id AND c.deleted_at IS NULL
     WHERE a.deleted_at IS NULL AND a.case_id <> ?
       AND a.created_at = (
         SELECT MAX(a2.created_at) FROM uw_assessments a2
         WHERE a2.case_id = a.case_id AND a2.deleted_at IS NULL
       )
     ORDER BY a.created_at DESC LIMIT ?`,
    [excludeCaseId, limit],
  );
}

// ── 复查提醒 ──────────────────────────────────────────────────────────
/** 到期未完成（含逾期）的复查提醒，按到期日升序；供首页待办与系统通知使用 */
export function dueFollowups(today: string): IUwFollowup[] {
  return queryAll<IUwFollowup>(
    `SELECT * FROM uw_followups
     WHERE deleted_at IS NULL AND done = 0 AND due_date <> '' AND due_date <= ?
     ORDER BY due_date ASC`, [today]);
}

/** 待办数量（未完成，含未到期）—— 首页角标 */
export function pendingFollowupCount(): number {
  return (sqlPort.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM uw_followups WHERE deleted_at IS NULL AND done = 0`)[0]?.n) ?? 0;
}
