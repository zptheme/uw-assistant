// 业务实体类型（与 SQLite 表结构一一对应）。金额字段一律以「分」存储。
// EXPORTS: IBase, Gender, IUwCase, IUwCaseDoc, IUwAssessment, IUwDisease, IUwFollowup, IOperationLog,
//          IAppSetting, AppRole, UwConclusion, CaseStatus, ApplyProduct, Severity, TreatmentStatus
import type { RepositoryPort } from '@/db/ports';

export interface IBase {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type Gender = 'male' | 'female';

/** 角色：只读 / 核保员 / 管理员（本地角色，无服务端账号体系） */
export type AppRole = 'viewer' | 'underwriter' | 'admin';

export const ROLE_META: Record<AppRole, { label: string; desc: string }> = {
  viewer: { label: '只读', desc: '只能查看案例、结论与知识库，不能录入或评估' },
  underwriter: { label: '核保员', desc: '录入案例、管理病史资料、发起评估、导出' },
  admin: { label: '管理员', desc: '核保员全部权限 + 设置、PIN、角色切换、备份恢复与清空数据' },
};

/** 核保结论五档 + 人工兜底（数值越大越严） */
export type UwConclusion = 'standard' | 'preferred' | 'rated' | 'excluded' | 'deferred' | 'declined' | 'manual';

export const CONCLUSION_META: Record<UwConclusion, { label: string; level: number; tone: 'success' | 'info' | 'warning' | 'violet' | 'danger' | 'muted' }> = {
  preferred: { label: '优选体', level: 1, tone: 'success' },
  standard: { label: '标体承保', level: 2, tone: 'success' },
  rated: { label: '加费承保', level: 3, tone: 'warning' },
  excluded: { label: '责任除外', level: 4, tone: 'violet' },
  deferred: { label: '延期承保', level: 5, tone: 'info' },
  declined: { label: '拒保', level: 6, tone: 'danger' },
  manual: { label: '建议人工', level: 7, tone: 'muted' },
};

export type CaseStatus = 'draft' | 'done' | 'archived';
export type ApplyProduct = '重疾险' | '医疗险' | '寿险' | '意外险' | '年金险' | '其他险种';
export type Severity = '轻度' | '中度' | '重度' | '未分级';
export type TreatmentStatus = '治疗中' | '已痊愈' | '手术史' | '服药中' | '未治疗';

/** 核保案例：一次「带病投保预判」的完整输入（客户 + 疾病 + 投保计划） */
export interface IUwCase extends IBase {
  /** 对外关联标识：预留接回智能展业系统（对应其客户 external_id 口径） */
  external_id: string;
  applicant_name: string;
  gender: Gender | '';
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  smoking: '' | '无' | '已戒' | '偶尔' | '经常';
  drinking: '' | '无' | '已戒' | '偶尔' | '经常';
  occupation: string;
  /** 主诊断疾病名：本地检索的第一关键词 */
  disease_name: string;
  disease_category: string;
  severity: Severity;
  diagnosed_at: string;
  duration: string;
  treatment_status: TreatmentStatus | '';
  complications: string;
  family_history: string;
  apply_product: ApplyProduct;
  /** 申请保额（分） */
  apply_amount: number;
  notes: string;
  status: CaseStatus;
}

/** 病史资料：挂在案例下的门诊/住院/检查/手术/体检记录（文字化摘要） */
export interface IUwCaseDoc extends IBase {
  case_id: string;
  kind: string;
  hospital: string;
  doc_date: string;
  diagnosis: string;
  summary: string;
}

export type UwConfidence = '高' | '中' | '低';

/** 核保评估结果：一次评估的完整输出（本地规则 + 可选大模型） */
export interface IUwAssessment extends IBase {
  case_id: string;
  conclusion: UwConclusion;
  confidence: UwConfidence;
  summary: string;
  /** JSON 数组：逐条核保理由（按险种维度） */
  reasons: string;
  /** JSON 数组：命中的知识库证据（id/name/category/advice 摘要） */
  evidence: string;
  local_hits: number;
  ai_used: number;
  model_name: string;
  created_by: string;
  /** 评估时缺失的关键告知项数：>0 表示依据不完整，结论可信度受限 */
  missing_critical: number;
  /** 人工复核：'' 未复核 / ok 已确认 / revised 已修正 */
  review_status: '' | 'ok' | 'revised';
  review_note: string;
  reviewed_by: string;
  reviewed_at: string;
}

/** 核保知识库条目（与智能展业系统 uw_diseases 同构同源） */
export interface IUwDisease extends IBase {
  name: string;
  category: string;
  summary: string;
  advice: string;
  hot: number;
  source: string;
}

export interface IOperationLog extends IBase {
  action: string;
  detail: string;
}

export interface IAppSetting extends IBase {
  key: string;
  value: string;
}

/** 复查提醒：延期 / 除外结论设定到期日，到期在通知栏与首页提醒 */
export interface IUwFollowup extends IBase {
  case_id: string;
  assessment_id: string;
  conclusion: UwConclusion;
  /** 到期日，本地时区 YYYY-MM-DD */
  due_date: string;
  note: string;
  /** 0 未完成 / 1 已完成 */
  done: number;
  done_at: string;
}

// 仓储契约的类型再导出：业务层只认 RepositoryPort
export type Repo<T extends IBase> = RepositoryPort<T>;
