// 全站内存镜像：写库 → 回读权威行 → 整行替换 / 摘除。
// 知识库（uw_diseases 14974 条）刻意不进内存镜像 —— 只在知识库页 / 评估时按需查询。
// EXPORTS: useAppStore
import { create } from 'zustand';
import {
  deleteCaseCascade, getSetting, logAction, repos, restoreCaseCascade, upsertSetting,
} from '@/db/repositories';
import { initDatabase, persistNow } from '@/db/database';
import type { IOperationLog, IUwAssessment, IUwCase, IUwCaseDoc, IUwFollowup, UwConclusion } from '@/data/types';
import { readCurrentRole, setCurrentRole as persistRole } from '@/lib/auth';
import type { AppRole } from '@/data/types';
import { ROLE_META } from '@/data/types';
import { DEFAULT_AVATAR } from '@/lib/avatar';
import { addDaysISO } from '@/lib/date';
import { bootMark } from '@/lib/bootPerf';

export interface CaseForm {
  applicant_name: string;
  gender: '' | 'male' | 'female';
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  smoking: '' | '无' | '已戒' | '偶尔' | '经常';
  drinking: '' | '无' | '已戒' | '偶尔' | '经常';
  occupation: string;
  disease_name: string;
  disease_category: string;
  severity: string;
  diagnosed_at: string;
  duration: string;
  treatment_status: string;
  complications: string;
  family_history: string;
  apply_product: string;
  apply_amount: number; // 分
  notes: string;
}

export const EMPTY_CASE_FORM: CaseForm = {
  applicant_name: '', gender: '', age: null, height_cm: null, weight_kg: null,
  smoking: '', drinking: '', occupation: '', disease_name: '', disease_category: '',
  severity: '未分级', diagnosed_at: '', duration: '', treatment_status: '', complications: '',
  family_history: '', apply_product: '', apply_amount: 0, notes: '',
};

interface DataBag {
  cases: IUwCase[];
  docs: IUwCaseDoc[];
  assessments: IUwAssessment[];
  followups: IUwFollowup[];
  logs: IOperationLog[];
}

const emptyData = (): DataBag => ({ cases: [], docs: [], assessments: [], followups: [], logs: [] });

type MirrorKey = keyof DataBag;

type MirrorChange = { kind: 'upsert'; row: { id: string } } | { kind: 'remove'; id: string };

function applyMirrorChange(
  set: (fn: (s: AppState) => Partial<AppState>) => void,
  key: MirrorKey,
  change: MirrorChange,
): void {
  set((s) => {
    const arr = s.data[key];
    const next = change.kind === 'remove'
      ? arr.filter((it) => it.id !== change.id)
      : arr.some((it) => it.id === change.row.id)
        ? arr.map((it) => (it.id === change.row.id ? change.row : it))
        : [change.row, ...arr];
    return { data: { ...s.data, [key]: next } };
  });
}

interface AppState {
  ready: boolean;
  role: AppRole;
  data: DataBag;
  /** 列表 / 导出默认给客户姓名打码（设置页可关） */
  uiMaskNames: boolean;
  /** 字号模式：normal 标准 / large 大字（根字号 16 → 18px，全站 rem 尺寸同比例放大） */
  uiTextScale: 'normal' | 'large';
  /** 个性设置：显示昵称 / 个性签名 / 头像（robot:<preset> 或 data:image/jpeg;base64） */
  uiNickname: string;
  uiSignature: string;
  uiAvatar: string;

  init(): Promise<void>;
  reloadAll(): void;
  switchRole(role: AppRole): void;
  setMaskNames(v: boolean): void;
  setTextScale(v: 'normal' | 'large'): void;
  setNickname(v: string): void;
  setSignature(v: string): void;
  setAvatar(v: string): void;
  /** 人工复核留痕：核保员对结论「已确认 / 已修正」并留原因 */
  reviewAssessment(id: string, status: 'ok' | 'revised', note: string): void;

  saveCase(form: CaseForm, id?: string): IUwCase;
  deleteCase(id: string): void;
  restoreCase(id: string): void;
  setCaseStatus(id: string, status: IUwCase['status']): void;

  saveDoc(doc: Omit<IUwCaseDoc, 'id' | 'created_at' | 'updated_at' | 'deleted_at'>, id?: string): void;
  deleteDoc(id: string): void;

  /** 设 / 改复查提醒（一案例一到期项，重复设置覆盖旧的未完成项） */
  saveFollowup(caseId: string, assessmentId: string, conclusion: UwConclusion, dueDate: string, note: string): IUwFollowup;
  /** 完成 / 取消完成复查提醒 */
  toggleFollowupDone(id: string): void;
  /** 延后复查提醒（按天），返回原到期日便于撤销 */
  postponeFollowup(id: string, days: number): string | null;
  /** 恢复 / 指定复查到期日 */
  setFollowupDueDate(id: string, dueDate: string): void;
  deleteFollowup(id: string): void;
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  role: 'admin',
  data: emptyData(),
  uiMaskNames: true,
  uiTextScale: 'normal',
  uiNickname: '核保师',
  uiSignature: '',
  uiAvatar: DEFAULT_AVATAR,

  async init() {
    await initDatabase();
    set({
      role: readCurrentRole(),
      ready: true,
      uiMaskNames: getSetting('ui.maskNames', true),
      uiTextScale: getSetting<'normal' | 'large'>('ui.textScale', 'normal'),
      uiNickname: getSetting('ui.nickname', '核保师') || '核保师',
      uiSignature: getSetting('ui.signature', ''),
      uiAvatar: getSetting('ui.avatar', DEFAULT_AVATAR) || DEFAULT_AVATAR,
    });
    get().reloadAll();
    bootMark('store-ready');
  },

  reloadAll() {
    set({
      data: {
        cases: repos.cases.list(),
        docs: repos.docs.list(),
        assessments: repos.assessments.list(),
        followups: repos.followups.list(),
        logs: repos.logs.list().slice(0, 200),
      },
    });
  },

  switchRole(role: AppRole) {
    persistRole(role);
    set({ role });
  },

  setMaskNames(v) {
    upsertSetting('ui.maskNames', v);
    set({ uiMaskNames: v });
  },

  setTextScale(v) {
    upsertSetting('ui.textScale', v);
    set({ uiTextScale: v });
  },

  setNickname(v) {
    const name = v.trim().slice(0, 8) || '核保师';
    upsertSetting('ui.nickname', name);
    set({ uiNickname: name });
  },

  setSignature(v) {
    const sig = v.trim().slice(0, 24);
    upsertSetting('ui.signature', sig);
    set({ uiSignature: sig });
  },

  setAvatar(v) {
    const avatar = v && v.length <= 2_000_000 ? v : DEFAULT_AVATAR;
    upsertSetting('ui.avatar', avatar);
    set({ uiAvatar: avatar });
  },

  reviewAssessment(id, status, note) {
    repos.assessments.update(id, {
      review_status: status,
      review_note: note.trim(),
      reviewed_by: ROLE_META[get().role].label,
      reviewed_at: new Date().toISOString(),
    });
    const row = repos.assessments.get(id);
    if (row) applyMirrorChange(set, 'assessments', { kind: 'upsert', row });
    logAction('人工复核', `评估 ${id.slice(0, 6)} · ${status === 'ok' ? '已确认' : '已修正'}${note.trim() ? `：${note.trim()}` : ''}`);
    void persistNow();
  },

  saveCase(form, id) {
    const payload = { ...form, apply_amount: form.apply_amount };
    let row: IUwCase;
    if (id) {
      repos.cases.update(id, payload as never);
      row = repos.cases.get(id) as IUwCase;
      logAction('核保案例', `更新「${row.applicant_name}」${row.disease_name}`);
    } else {
      row = repos.cases.insert({ ...payload, external_id: '', status: 'draft' } as never);
      logAction('核保案例', `新建「${row.applicant_name}」${row.disease_name}`);
    }
    applyMirrorChange(set, 'cases', { kind: 'upsert', row });
    void persistNow();
    return row;
  },

  deleteCase(id) {
    const kase = repos.cases.get(id);
    deleteCaseCascade(id, false);
    if (kase) logAction('核保案例', `删除「${kase.applicant_name}」${kase.disease_name}（连带病史资料与评估记录）`);
    // 级联影响三张表：直接整表重载，简单可靠（案例量级小，开销可忽略）
    get().reloadAll();
  },

  restoreCase(id) {
    restoreCaseCascade(id);
    const kase = repos.cases.get(id);
    if (kase) logAction('核保案例', `从回收站恢复「${kase.applicant_name}」`);
    get().reloadAll();
  },

  setCaseStatus(id, status) {
    repos.cases.update(id, { status });
    const row = repos.cases.get(id);
    if (row) {
      applyMirrorChange(set, 'cases', { kind: 'upsert', row });
      logAction('核保案例', `「${row.applicant_name}」状态改为${status === 'done' ? '已评估' : status === 'archived' ? '归档' : '草稿'}`);
    }
    void persistNow();
  },

  saveDoc(doc, id) {
    if (id) {
      repos.docs.update(id, doc as never);
      const row = repos.docs.get(id);
      if (row) applyMirrorChange(set, 'docs', { kind: 'upsert', row });
      logAction('病史资料', `更新「${doc.kind}」${doc.hospital}`);
    } else {
      const row = repos.docs.insert(doc as never);
      applyMirrorChange(set, 'docs', { kind: 'upsert', row });
      logAction('病史资料', `新增「${doc.kind}」${doc.hospital}`);
    }
    void persistNow();
  },

  deleteDoc(id) {
    const doc = repos.docs.get(id);
    repos.docs.softDelete(id);
    applyMirrorChange(set, 'docs', { kind: 'remove', id });
    if (doc) logAction('病史资料', `删除「${doc.kind}」${doc.hospital}`);
    void persistNow();
  },

  saveFollowup(caseId, assessmentId, conclusion, dueDate, note) {
    // 一案例只保留一个未完成提醒：重复设置先软删旧的，避免到期通知重复打扰
    const existing = repos.followups.where('case_id', caseId).filter((f) => f.done === 0);
    for (const f of existing) repos.followups.softDelete(f.id);
    const row = repos.followups.insert({
      case_id: caseId, assessment_id: assessmentId, conclusion,
      due_date: dueDate, note: note.trim(), done: 0, done_at: '',
    });
    const kase = repos.cases.get(caseId);
    logAction('复查提醒', `「${kase?.applicant_name ?? ''}」${conclusion} · 到期 ${dueDate}`);
    applyMirrorChange(set, 'followups', { kind: 'upsert', row });
    void persistNow();
    return row;
  },

  toggleFollowupDone(id) {
    const row = repos.followups.get(id);
    if (!row) return;
    const done = row.done ? 0 : 1;
    repos.followups.update(id, { done, done_at: done ? new Date().toISOString() : '' });
    const updated = repos.followups.get(id);
    if (updated) applyMirrorChange(set, 'followups', { kind: 'upsert', row: updated });
    void persistNow();
  },

  postponeFollowup(id, days) {
    const row = repos.followups.get(id);
    if (!row) return null;
    const prev = row.due_date;
    const next = addDaysISO(row.due_date || new Date().toISOString().slice(0, 10), days);
    repos.followups.update(id, { due_date: next });
    const updated = repos.followups.get(id);
    if (updated) applyMirrorChange(set, 'followups', { kind: 'upsert', row: updated });
    void persistNow();
    return prev;
  },

  setFollowupDueDate(id, dueDate) {
    const row = repos.followups.get(id);
    if (!row) return;
    repos.followups.update(id, { due_date: dueDate });
    const updated = repos.followups.get(id);
    if (updated) applyMirrorChange(set, 'followups', { kind: 'upsert', row: updated });
    void persistNow();
  },

  deleteFollowup(id) {
    repos.followups.softDelete(id);
    applyMirrorChange(set, 'followups', { kind: 'remove', id });
    void persistNow();
  },
}));

/** 便捷读取：设置键（AI 配置等不进镜像的小对象按需读） */
export { getSetting };
