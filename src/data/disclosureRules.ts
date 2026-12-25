// 健康告知补全规则（纯声明数据）：domain/disclosure.ts 的唯一规则来源。
// 说明：知识库 14974 条的 advice 是自然语言，没有结构化的「告知必填项」字段；
// 这里用疾病关键词命中一组「带病投保最常被追问的关键项」，属于规则声明，不是示例数据。
// EXPORTS: DisclosureRule, UNIVERSAL_RULES, DISCLOSURE_RULES

export interface DisclosureRule {
  key: string;
  label: string;
  hint: string;
  critical: boolean;
  /** 专属项：命中 disease_name / category 后启用 */
  match?: string[];
  /** 专属项的补全判据：补充说明或病史摘要里出现任一关键词即视为已告知 */
  check?: string[];
  /** universal=对照案例固定字段；specific=对照自由文本关键词 */
  scope: 'universal' | 'specific';
}

/** 所有带病投保都该有的基础告知（对照 IUwCase 固定字段 / 病史资料类型） */
export const UNIVERSAL_RULES: DisclosureRule[] = [
  { key: 'diagnosed_at', label: '确诊时间', hint: '首次确诊的大致年月', critical: true, scope: 'universal' },
  { key: 'duration', label: '病程', hint: '从确诊至今的时长与稳定情况', critical: true, scope: 'universal' },
  { key: 'treatment_status', label: '治疗状态', hint: '治疗中 / 已痊愈 / 手术史 / 服药中', critical: true, scope: 'universal' },
  { key: 'exam_report', label: '近期检查报告', hint: '最近一次复查结果（报告要点）', critical: true, scope: 'universal' },
  { key: 'complications', label: '并发症 / 合并症', hint: '有无其他合并疾病', critical: false, scope: 'universal' },
  { key: 'family_history', label: '家族史', hint: '直系亲属同类疾病情况', critical: false, scope: 'universal' },
];

/** 疾病专属关键项：match 命中疾病名或医学分类时追加 */
export const DISCLOSURE_RULES: { match: string[]; items: DisclosureRule[] }[] = [
  {
    match: ['结节', '甲状腺', '乳腺', '肺结节'],
    items: [
      { key: 'nodule_grade', label: '分级 / 分类', hint: '如 TI-RADS、BI-RADS、Lung-RADS 分级', critical: true, scope: 'specific', check: ['分级', '级', 'rads', 'RADS', '类别'] },
      { key: 'nodule_size', label: '结节大小', hint: '最大径线（mm）及变化', critical: true, scope: 'specific', check: ['mm', '毫米', 'cm', '大小', '直径'] },
      { key: 'nodule_recheck', label: '随访复查', hint: '最近复查时间与结论（是否增大）', critical: false, scope: 'specific', check: ['复查', '随访', '无变化', '稳定'] },
    ],
  },
  {
    match: ['高血压', '血压'],
    items: [
      { key: 'bp_value', label: '血压控制值', hint: '近期收缩压 / 舒张压范围', critical: true, scope: 'specific', check: ['血压', 'mmHg', '控制'] },
      { key: 'bp_meds', label: '用药情况', hint: '服药种类与是否规律控制', critical: true, scope: 'specific', check: ['用药', '服药', '药物', '降压'] },
      { key: 'bp_organ', label: '靶器官损害', hint: '心 / 脑 / 肾 / 眼底有无并发症', critical: false, scope: 'specific', check: ['并发症', '肾功能', '眼底', '心电图', '脑'] },
    ],
  },
  {
    match: ['糖尿病', '血糖'],
    items: [
      { key: 'glucose', label: '血糖指标', hint: '空腹血糖 / 糖化血红蛋白', critical: true, scope: 'specific', check: ['血糖', '糖化', 'HbA1c', 'mmol'] },
      { key: 'diabetes_complication', label: '并发症', hint: '视网膜 / 肾脏 / 神经等并发症', critical: false, scope: 'specific', check: ['并发症', '视网膜', '肾病', '周围神经'] },
    ],
  },
  {
    match: ['乙肝', '肝炎', '肝', '丙肝'],
    items: [
      { key: 'liver_func', label: '肝功能', hint: '转氨酶等指标是否正常', critical: true, scope: 'specific', check: ['肝功能', '转氨酶', 'ALT', 'AST'] },
      { key: 'virus_load', label: '病毒复制', hint: '病毒载量 / 是否活动期', critical: false, scope: 'specific', check: ['病毒', 'DNA', '复制', '活动'] },
      { key: 'liver_img', label: '肝脏影像', hint: '超声 / CT 结论', critical: false, scope: 'specific', check: ['超声', 'B超', 'CT', '影像'] },
    ],
  },
  {
    match: ['心脏', '冠心病', '心律失常', '心肌', '瓣膜'],
    items: [
      { key: 'heart_func', label: '心功能', hint: '心功能分级 / 射血分数', critical: true, scope: 'specific', check: ['心功能', '射血', 'EF', 'NYHA'] },
      { key: 'heart_exam', label: '检查依据', hint: '心电图 / 心脏超声结论', critical: true, scope: 'specific', check: ['心电图', '心脏超声', '彩超', '动态心电'] },
    ],
  },
  {
    match: ['肿', '癌', '恶性', '肿瘤'],
    items: [
      { key: 'pathology', label: '病理结果', hint: '良恶性 / 病理分型', critical: true, scope: 'specific', check: ['病理', '良性', '恶性', '分期'] },
      { key: 'tumor_recheck', label: '复查与生存期', hint: '最近复查时间与后续治疗情况', critical: true, scope: 'specific', check: ['复查', '随访', '术后', '生存'] },
    ],
  },
];
