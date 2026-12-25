// 版本化迁移：表结构只增不改（改结构必须抬版本），数据落库由各版本 statements / loadStatements 提供。
// 知识库数据（uw_diseases，共 14974 条 SQL，约 11 MB）走 loadStatements 惰性加载 ——
// 只有「这一版迁移确实要执行」时才 import，已建过库的启动路径上不解析这 11 MB。
// 批大小 BULK_CHUNK=200：单批约 150 KB，整库一次性提交会打爆 wasm 堆（memory access out of bounds）。
// EXPORTS: runMigrations, MIGRATIONS, BASE_STATEMENTS, LATEST_VERSION
import type { Database } from 'sql.js';
import { uid } from './database';
import { diseaseProfile } from '@/domain/diseaseProfile';
import { ADVICE_PREFIX, renderAdvice, renderSummary } from '@/domain/diseaseAdvice';

interface Migration {
  version: number;
  name: string;
  statements: string[];
  /** 大数据量版本（知识库）惰性加载：返回全量 INSERT 语句 */
  loadStatements?: () => Promise<string[]>;
  /** 需要逐行计算的数据迁移（如按病种口径重写建议文本），在事务内执行 */
  apply?: (db: Database) => void;
}

export const BASE_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL
  )`,
];

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'v1-base',
    statements: [
      `CREATE TABLE IF NOT EXISTS settings (
        id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, value TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS logs (
        id TEXT PRIMARY KEY, action TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      // 核保知识库：表结构与智能展业系统完全一致（同源同版本），数据由 v2-v5 四批落库
      `CREATE TABLE IF NOT EXISTS uw_diseases (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '其他',
        summary TEXT DEFAULT '', advice TEXT DEFAULT '', hot INTEGER DEFAULT 0,
        source TEXT DEFAULT '内置',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      // 注意：uw_diseases 的两个索引不在这里建。首次安装会连续写入 14974 行，
      // 先建索引会让每一行插入都维护 B-tree；统一放到 v10（数据落完后再建），
      // 已有库的索引由 v1 建过，v10 用 IF NOT EXISTS 安全跳过。
      // 核保案例：一次「带病投保预判」的完整输入
      `CREATE TABLE IF NOT EXISTS uw_cases (
        id TEXT PRIMARY KEY, external_id TEXT NOT NULL DEFAULT '',
        applicant_name TEXT NOT NULL DEFAULT '', gender TEXT NOT NULL DEFAULT '',
        age INTEGER, height_cm INTEGER, weight_kg REAL,
        smoking TEXT NOT NULL DEFAULT '', drinking TEXT NOT NULL DEFAULT '',
        occupation TEXT NOT NULL DEFAULT '',
        disease_name TEXT NOT NULL DEFAULT '', disease_category TEXT NOT NULL DEFAULT '',
        severity TEXT NOT NULL DEFAULT '未分级', diagnosed_at TEXT NOT NULL DEFAULT '',
        duration TEXT NOT NULL DEFAULT '', treatment_status TEXT NOT NULL DEFAULT '',
        complications TEXT NOT NULL DEFAULT '', family_history TEXT NOT NULL DEFAULT '',
        apply_product TEXT NOT NULL DEFAULT '', apply_amount INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_uw_cases_disease ON uw_cases(disease_name)`,
      `CREATE INDEX IF NOT EXISTS idx_uw_cases_status ON uw_cases(status)`,
      // 病史资料：挂在案例下的门诊/住院/检查/手术/体检记录（文字化摘要）
      `CREATE TABLE IF NOT EXISTS uw_case_docs (
        id TEXT PRIMARY KEY, case_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT '其他', hospital TEXT NOT NULL DEFAULT '',
        doc_date TEXT NOT NULL DEFAULT '', diagnosis TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_uw_case_docs_case ON uw_case_docs(case_id)`,
      // 评估记录：一次评估的完整输出（本地规则 + 可选大模型）
      `CREATE TABLE IF NOT EXISTS uw_assessments (
        id TEXT PRIMARY KEY, case_id TEXT NOT NULL,
        conclusion TEXT NOT NULL DEFAULT 'manual', confidence TEXT NOT NULL DEFAULT '低',
        summary TEXT NOT NULL DEFAULT '', reasons TEXT NOT NULL DEFAULT '[]',
        evidence TEXT NOT NULL DEFAULT '[]', local_hits INTEGER NOT NULL DEFAULT 0,
        ai_used INTEGER NOT NULL DEFAULT 0, model_name TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_uw_assessments_case ON uw_assessments(case_id)`,
      // 核保问答留痕（沿用智能展业系统 v13 结构；UI 暂未启用，表先建好占位）
      `CREATE TABLE IF NOT EXISTS uw_chats (
        id TEXT PRIMARY KEY, question TEXT NOT NULL DEFAULT '', answer TEXT NOT NULL DEFAULT '',
        hits TEXT DEFAULT '[]', q_key TEXT NOT NULL DEFAULT '', ask_count INTEGER DEFAULT 1,
        last_asked_at TEXT DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_uw_chats_qkey ON uw_chats(q_key)`,
    ],
  },
  // ── 核保知识库四批落库（157 / 1891 / 4207 / 8719 = 14974 条，与原系统同源）──
  // INSERT OR IGNORE：id 分段不冲突，重放安全；这是随版本走的知识资产，不是种子数据。
  {
    version: 2,
    name: 'v2-uw-batch-1',
    statements: [],
    loadStatements: async () => (await import('./uwDiseaseData')).UW_DISEASE_STATEMENTS,
  },
  {
    version: 3,
    name: 'v3-uw-batch-2',
    statements: [],
    loadStatements: async () => (await import('./uwDiseaseData2')).UW_DISEASE_STATEMENTS_2,
  },
  {
    version: 4,
    name: 'v4-uw-batch-3',
    statements: [],
    loadStatements: async () => (await import('./uwDiseaseData3')).UW_DISEASE_STATEMENTS_3,
  },
  {
    version: 5,
    name: 'v5-uw-batch-4',
    statements: [],
    loadStatements: async () => (await import('./uwDiseaseData4')).UW_DISEASE_STATEMENTS_4,
  },
  {
    version: 6,
    name: 'v6-followups',
    statements: [
      // 复查提醒：延期 / 除外结论设到期日，到期在首页与通知栏提示；随案例级联软删 / 恢复 / 硬删
      `CREATE TABLE IF NOT EXISTS uw_followups (
        id TEXT PRIMARY KEY, case_id TEXT NOT NULL, assessment_id TEXT NOT NULL DEFAULT '',
        conclusion TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, done_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_uw_followups_case ON uw_followups(case_id)`,
      `CREATE INDEX IF NOT EXISTS idx_uw_followups_due ON uw_followups(due_date)`,
    ],
  },
  {
    version: 7,
    name: 'v7-basis-guard-review',
    statements: [
      // 依据充分性：评估时缺失的关键告知项数（0 = 依据完整）
      `ALTER TABLE uw_assessments ADD COLUMN missing_critical INTEGER NOT NULL DEFAULT 0`,
      // 人工复核留痕：核保员对结论「已确认 / 已修正 + 原因」，合规追溯用
      `ALTER TABLE uw_assessments ADD COLUMN review_status TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE uw_assessments ADD COLUMN review_note TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE uw_assessments ADD COLUMN reviewed_by TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE uw_assessments ADD COLUMN reviewed_at TEXT NOT NULL DEFAULT ''`,
    ],
  },
  {
    version: 8,
    name: 'v8-uw-advice-rewrite',
    statements: [],
    // 知识库建议文本重写：批量落库的 1.4 万条原文是同一套模板句，这里按病种口径
    // （病种意见库 + 病类规则）逐条重算，写回 advice / summary，让数据本身就是专业口径。
    // 只改「模板生成」的条目：人工整理的首批 157 条原文保留不动。
    apply: (db) => {
      const res = db.exec('SELECT id, name, category, summary, advice FROM uw_diseases');
      if (res.length === 0) return;
      const stmt = db.prepare('UPDATE uw_diseases SET advice = ?, summary = ?, updated_at = ? WHERE id = ?');
      const now = new Date().toISOString();
      for (const row of res[0].values) {
        const id = String(row[0]);
        const name = String(row[1] ?? '');
        const category = String(row[2] ?? '');
        const summary = String(row[3] ?? '');
        const advice = String(row[4] ?? '');
        const generated = /的关键在于/.test(advice)
          || /属[\u4e00-\u9fa5]{2,8}系统范畴/.test(summary)
          || advice.startsWith(ADVICE_PREFIX);
        if (!generated) continue;
        // 只吃病名与分类：旧建议里的「必要时手术」这类措辞会干扰要素解析
        const prof = diseaseProfile({ name, category, summary: '', advice: '' });
        stmt.run([renderAdvice(prof), renderSummary(prof), now, id]);
      }
      stmt.free();
    },
  },
  {
    version: 9,
    name: 'v9-protect-knowledge',
    statements: [
      // 旧版「清空数据」曾允许把内置知识库一并软删；升级到这里统一复活，
      // 之后清空数据只处理案例 / 日志 / 设置，不再包含 uw_diseases。
      `UPDATE uw_diseases SET deleted_at = NULL WHERE deleted_at IS NOT NULL`,
    ],
  },
  {
    version: 10,
    name: 'v10-uw-disease-indexes',
    statements: [
      // 首批 14974 条落库完成后再建索引（v1 新建库不再提前建）；
      // 已有库在 v1 已建过同名索引，IF NOT EXISTS 直接跳过。
      `CREATE INDEX IF NOT EXISTS idx_uw_diseases_category ON uw_diseases(category)`,
      `CREATE INDEX IF NOT EXISTS idx_uw_diseases_name ON uw_diseases(name)`,
    ],
  },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

const NO_STATEMENTS: string[] = [];
/** 单批合并的语句条数：见文件头 BULK_CHUNK 说明 */
const BULK_CHUNK = 200;

/**
 * 应用尚未执行的迁移，返回是否真的执行了（用于判断要不要立刻落盘）。
 * ⚠️ async 的：知识库数据（11 MB）走惰性 import，已建过库时一条都不会加载。
 */
export async function runMigrations(db: Database): Promise<boolean> {
  db.run('PRAGMA foreign_keys = ON');
  db.run(BASE_STATEMENTS[0]);
  const existing = new Set<number>();
  const rows = db.exec('SELECT version FROM migrations');
  if (rows.length > 0 && rows[0].values.length > 0) {
    for (const v of rows[0].values) existing.add(Number(v[0]));
  }

  let applied = 0;
  for (const m of MIGRATIONS) {
    if (existing.has(m.version)) continue;
    const bulk = m.loadStatements ? await m.loadStatements() : NO_STATEMENTS;
    db.run('BEGIN TRANSACTION');
    try {
      for (const sql of m.statements ?? NO_STATEMENTS) db.run(sql);
      for (let i = 0; i < bulk.length; i += BULK_CHUNK) {
        db.run(bulk.slice(i, i + BULK_CHUNK).join(';\n'));
      }
      if (m.apply) m.apply(db);
      const stmt = db.prepare('INSERT INTO migrations (version, name, applied_at) VALUES (?, ?, ?)');
      stmt.run([m.version, m.name, new Date().toISOString()]);
      stmt.free();
      db.run('COMMIT');
      applied += 1;
    } catch (e) {
      db.run('ROLLBACK');
      throw new Error(`迁移 v${m.version} 失败: ${String(e)}`);
    }
  }
  return applied > 0;
}

/** 生成不重复的行 id（迁移回填数据用不到，业务插入走 repository 的 uid） */
export function migrationUid(): string {
  return uid();
}
