// 表结构单源声明：列名 / 清空类别 / 表标签只在这里登记一次。
// 仓储列白名单（repositories.ts）、备份校验指纹（dbVerify.ts）、清空数据（repositories.clearByCategories）
// 三处全部派生自这份声明 —— 加表 / 加列只改这里。
// 放在 data/ 而不是 db/：domain 层不得 import '@/db'（domain 零 IO 的边界依赖这一点）。
// EXPORTS: TABLE_SPECS, columnsOf, clearTables, CLEAR_CATEGORIES

export interface TableSpec {
  table: string;
  /** UI 里的人话表名（备份校验、体检报错用） */
  label: string;
  columns: string[];
  /** 归属的清空类别；'never' 表示内置资产，永不被「清空数据」删除 */
  clearCategory: ClearCategory | 'never';
}

/** 用户可在「清空数据」里勾选的类别；知识库属于内置资产，不在此列 */
export type ClearCategory = 'cases' | 'logs' | 'system';

export const CLEAR_CATEGORIES: { key: ClearCategory; label: string; desc: string }[] = [
  { key: 'cases', label: '核保案例', desc: '案例、病史资料、评估记录与复查提醒（相互级联）' },
  { key: 'logs', label: '操作日志', desc: '本机操作留痕' },
  { key: 'system', label: '系统设置', desc: 'AI 模型配置、PIN、个性化与角色偏好等键值' },
];

// 公共列由仓储基类（repository.ts BASE_COLUMNS）统一处理，不重复登记
export const TABLE_SPECS: TableSpec[] = [
  {
    table: 'uw_cases', label: '核保案例', clearCategory: 'cases',
    columns: [
      'external_id', 'applicant_name', 'gender', 'age', 'height_cm', 'weight_kg',
      'smoking', 'drinking', 'occupation', 'disease_name', 'disease_category',
      'severity', 'diagnosed_at', 'duration', 'treatment_status', 'complications',
      'family_history', 'apply_product', 'apply_amount', 'notes', 'status',
    ],
  },
  {
    table: 'uw_case_docs', label: '病史资料', clearCategory: 'cases',
    columns: ['case_id', 'kind', 'hospital', 'doc_date', 'diagnosis', 'summary'],
  },
  {
    table: 'uw_assessments', label: '评估记录', clearCategory: 'cases',
    columns: [
      'case_id', 'conclusion', 'confidence', 'summary', 'reasons', 'evidence',
      'local_hits', 'ai_used', 'model_name', 'created_by',
      'missing_critical', 'review_status', 'review_note', 'reviewed_by', 'reviewed_at',
    ],
  },
  {
    table: 'uw_followups', label: '复查提醒', clearCategory: 'cases',
    columns: ['case_id', 'assessment_id', 'conclusion', 'due_date', 'note', 'done', 'done_at'],
  },
  {
    // 知识库是随版本内置的知识资产，不参与「清空数据」
    table: 'uw_diseases', label: '核保知识库', clearCategory: 'never',
    columns: ['name', 'category', 'summary', 'advice', 'hot', 'source'],
  },
  {
    table: 'uw_chats', label: '核保问答留痕', clearCategory: 'cases',
    columns: ['question', 'answer', 'hits', 'q_key', 'ask_count', 'last_asked_at'],
  },
  { table: 'settings', label: '系统设置', clearCategory: 'system', columns: ['key', 'value'] },
  { table: 'logs', label: '操作日志', clearCategory: 'logs', columns: ['action', 'detail'] },
];

export function columnsOf(table: string): string[] {
  return TABLE_SPECS.find((s) => s.table === table)?.columns ?? [];
}

/** 按勾选的清空类别展开成表清单（顺序即执行顺序）；内置知识库（never）永远排除 */
export function clearTables(categories: ClearCategory[]): string[] {
  const set = new Set<string>(categories);
  return TABLE_SPECS
    .filter((s) => s.clearCategory !== 'never' && set.has(s.clearCategory))
    .map((s) => s.table);
}
