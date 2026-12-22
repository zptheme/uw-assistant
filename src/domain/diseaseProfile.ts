// 疾病核保口径引擎：从病名 + 分类推导「病种级」核保口径，替代全库统一的模板句。
//
// 为什么需要它：库内 1.4 万条里绝大多数是由 ICD 病名批量落库的，原文只有
// 「XX 属某系统范畴…寿险、重疾险：痊愈后多数标体承保」这类通用句，
// 对甲状腺结节和甲状腺癌给出同一套说法，专业上站不住。这里按病类 + 病名里的
// 分级 / 大小 / 良恶性 / 治疗状态 / 并发症等要素，逐险种推出结论与依据。
//
// 口径原则（与行业实务一致）：
//   ① 先定病类，再按要素修正，结论必须能说出「凭什么」；
//   ② 信息不足时给「延期 / 建议人工」，不硬凑标体；
//   ③ 同一病名在不同险种下结论可以不同（医疗险通常比重疾更严）。
//
// EXPORTS: diseaseProfile, type DiseaseProfile, type ProductVerdict, KB_PRODUCTS

import type { IUwDisease, UwConclusion } from '@/data/types';
import { opinionFor, type Item, type Row } from '@/domain/underwritingOpinion';

/** 知识库展示用的五个险种（防癌险不在案例投保意向里，仅知识库口径展示） */
export const KB_PRODUCTS = ['寿险', '重疾险', '医疗险', '防癌险', '意外险'] as const;

export interface ProductVerdict {
  product: string;
  tier: UwConclusion;
  /** 一句话依据，须能落到具体要素上 */
  reason: string;
  /** 加费幅度或承保条件，如「+25%」「除外甲状腺癌」 */
  rate?: string;
}

export interface DiseaseProfile {
  /** 病类 id，仅内部用 */
  family: string;
  familyLabel: string;
  /** 口径来源：病种意见库（人工整理）或病类规则 */
  source: 'disease' | 'family';
  /** 病种名（命中医种意见库时的徽章文案） */
  label: string;
  /** 是否为 ICD 批量落库、原文为模板句的条目 */
  template: boolean;
  /** 核保关注点（看什么） */
  focus: string[];
  /** 需要客户提供的资料 */
  docs: string[];
  verdicts: ProductVerdict[];
  /** 个体化提示 */
  note: string;
  /** 什么情况下可以申请复核 / 取消除外 */
  review?: string;
}

// ── 文本要素解析 ─────────────────────────────────────────────────────

interface Ctx {
  name: string;
  cat: string;
  text: string;
  /** 影像 / 血压等分级：TI-RADS 3 → 3，高血压 2 级 → 2，CKD 4 期 → 4 */
  grade: number | null;
  /** 分级带 a/b/c 后缀（4a、4b），或文本给出可疑征象 */
  suspicious: boolean;
  /** 病灶直径（mm），取文本里第一个尺寸 */
  sizeMm: number | null;
  has: (re: RegExp) => boolean;
}

const CN_NUM: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

function parseCtx(d: Pick<IUwDisease, 'name' | 'category' | 'summary' | 'advice'>): Ctx {
  const name = d.name.replace(/\s+/g, '');
  const text = `${name} ${d.summary || ''} ${d.advice || ''}`;
  // 病类判定只看病名与分类：库里 advice 常出现「…排除甲状腺癌」这类措辞，
  // 若把建议文本一起喂给分类器，甲状腺结节会被误判成恶性肿瘤。
  const scope = `${name} ${d.category || ''}`;
  let grade: number | null = null;
  let suspicious = false;
  // 4a / 4b / 4c 这类子分级按 4 类处理，并单独标记「影像可疑」
  const gradeHits = [
    ...text.matchAll(
      /(?:TI-RADS|BI-RADS|Lung-RADS|LI-RADS|PI-RADS)?\s*([1-6一二三四五六])\s*([abcABC])?\s*(?:级|类|期)/g,
    ),
  ];
  const grades = new Set(gradeHits.map((m) => CN_NUM[m[1]] ?? Number(m[1])));
  // 条目本身在讲「1~3 级标体、4 级延期」这类分流，不能抽一个分级当客户实情
  const multiTier =
    grades.size > 1 || /[1-6一二三四五六]\s*[~～\-—至到]\s*[1-6一二三四五六]\s*(?:级|类)/.test(text);
  if (!multiTier && grades.size === 1) {
    grade = [...grades][0];
    if (gradeHits.some((m) => m[2])) suspicious = true;
  }
  let sizeMm: number | null = null;
  const sm = text.match(/([<≤＜]?)\s*(\d+(?:\.\d+)?)\s*(mm|毫米|cm|厘米)/i);
  // 只给上限（＜1cm）时按「未给具体值」处理，避免把上限当成实际尺寸
  if (sm && !sm[1]) {
    const n = Number(sm[2]);
    sizeMm = /cm|厘米/i.test(sm[3]) ? n * 10 : n;
  }
  return {
    name,
    cat: d.category || '',
    text,
    grade: Number.isFinite(grade as number) ? grade : null,
    suspicious:
      suspicious ||
      (!multiTier && /边界不清|形态不规则|微小钙化|纵横比|毛刺|分叶|血流丰富/.test(text)),
    sizeMm,
    has: (re) => re.test(scope),
  };
}

const V = (product: string, tier: UwConclusion, reason: string): ProductVerdict => ({ product, tier, reason });

// ── 病类判定：顺序敏感，恶性 / 原位癌 / 交界性必须先于「瘤」「结节」 ──

const isMalignant = (c: Ctx) =>
  c.has(/癌|肉瘤|白血病|淋巴瘤|骨髓瘤|黑色素瘤|母细胞瘤|精原细胞瘤|恶性|转移/)
  && !c.has(/原位癌|上皮内瘤变|交界性|低度恶性|类癌|癌前/);

const isInSitu = (c: Ctx) => c.has(/原位癌|上皮内瘤变|CIN\s*[23]|AIN\s*[23]|高级别上皮内/);

const isBorderline = (c: Ctx) => c.has(/交界性|低度恶性|潜在恶性|类癌/);

const isBenignTumor = (c: Ctx) =>
  c.has(/腺瘤|肌瘤|脂肪瘤|血管瘤|纤维瘤|乳头状瘤|神经鞘瘤|错构瘤|囊腺瘤|良性肿瘤|囊肿/);

const isNodule = (c: Ctx) => c.has(/结节/);
const isPolyp = (c: Ctx) => c.has(/息肉/);
const isStone = (c: Ctx) => c.has(/结石/);
const isCyst = (c: Ctx) => c.has(/囊肿/);
const isInflammation = (c: Ctx) => c.has(/炎$|炎症|炎性|溃疡|糜烂|反流/);
const isInfection = (c: Ctx) =>
  c.has(/结核|乙肝|丙肝|病毒性肝炎|HIV|艾滋|梅毒|HPV|幽门螺杆菌|寄生虫|真菌|带状疱疹/);
const isMetabolic = (c: Ctx) =>
  c.has(/糖尿病|糖耐量|空腹血糖|高尿酸|痛风|血脂|胆固醇|甘油三酯|肥胖|甲亢|甲减|甲状腺功能|高同型半胱氨酸/);
const isCardio = (c: Ctx) =>
  c.has(/高血压|冠心病|心绞痛|心肌梗|心肌病|心律失常|房颤|早搏|传导阻滞|瓣膜|先心|房间隔|室间隔|动脉粥样|主动脉/);
const isCerebral = (c: Ctx) => c.has(/脑梗|脑出血|脑缺血|卒中|TIA|短暂性脑缺血|脑动脉瘤|脑血管/);
const isRenal = (c: Ctx) => c.has(/肾|CKD|尿毒症|透析|蛋白尿|肌酐/);
const isLiver = (c: Ctx) => c.has(/肝|转氨酶|ALT|AST|胆红素|肝硬化|脂肪肝/);
const isBlood = (c: Ctx) => c.has(/贫血|血小板|白细胞|血红蛋白|血友病|地贫|地中海|再障|骨髓/);
const isImmune = (c: Ctx) => c.has(/狼疮|类风湿|强直性脊柱炎|干燥综合征|血管炎|硬皮|皮肌炎|白塞|银屑病|痛风/);
const isNeuroPsych = (c: Ctx) =>
  c.has(/癫痫|抑郁|焦虑|精神分裂|双相|躁狂|强迫|帕金森|阿尔茨海默|痴呆|偏头痛|睡眠障碍|失眠|面瘫|三叉神经/);
const isEyeEnt = (c: Ctx) =>
  c.has(/白内障|青光眼|视网膜|近视|散光|中耳炎|鼻炎|鼻窦|扁桃体|突聋|耳鸣|眩晕|声带|打鼾|睡眠呼吸暂停/);
const isBone = (c: Ctx) =>
  c.has(/骨折|椎间盘|颈椎|腰椎|关节炎|骨质疏松|半月板|韧带|肌腱|肩周|腱鞘|脊柱|强直/);
const isGyn = (c: Ctx) =>
  c.has(/子宫|卵巢|宫颈|乳腺|妊娠|月经|多囊|盆腔|外阴|阴道|HPV|畸胎瘤|巧克力囊肿/);
const isPediatric = (c: Ctx) => c.has(/新生儿|先天|小儿|儿童|早产|黄疸|发育迟缓|自闭|多动/);
const isSurgeryHistory = (c: Ctx) => c.has(/术后|切除术后|置换术|成形术|修补术|造口|根治术/);
const isTrauma = (c: Ctx) => c.has(/外伤|挫伤|扭伤|烧伤|创伤|撞击|劳损|拉伤/);
const isLabFinding = (c: Ctx) =>
  c.has(/升高|降低|偏高|偏低|阳性|抗体|指标|蛋白|计数|比值|浓度|滴度/);
const isImagingFinding = (c: Ctx) =>
  c.has(/影|超声|CT|MRI|X线|内镜|占位|密度|信号|回声|钙化|增厚|肿大|积液/);
const isSymptom = (c: Ctx) =>
  c.has(/痛|晕|咳|喘|乏力|发热|心悸|麻木|瘙痒|皮疹|恶心|呕吐|腹泻|便秘|水肿|消瘦|盗汗/);

// ── 各病类的分险种口径 ───────────────────────────────────────────────

type Builder = (c: Ctx) => ProductVerdict[];

const FAMILIES: { id: string; label: string; match: (c: Ctx) => boolean; build: Builder }[] = [];

function family(id: string, label: string, match: (c: Ctx) => boolean, build: Builder) {
  FAMILIES.push({ id, label, match, build });
}

// 1. 恶性肿瘤
family('malignant', '恶性肿瘤', isMalignant, (c) => {
  const postOp = c.has(/术后|根治术后|切除后/);
  const longFree = c.has(/5\s*年|五年|无复发|无转移/);
  const early = c.has(/早期|I\s*期|Ⅰ期|原位/);
  const reasonLife = postOp && longFree
    ? `${c.name}术后满 5 年且无复发转移，个别公司可个案加费承保，多数仍拒保`
    : `${c.name}属恶性肿瘤，寿险通常拒保；治疗结束满 5 年无复发者可个案评估`;
  const reasonCi = early && postOp
    ? `${c.name}早期且已根治，重疾险多按延期 2–5 年后个案加费，难标体`
    : `${c.name}重疾险原则上拒保，仅极早期（如原位癌、I 期）术后可个案争取`;
  return [
    V('寿险', 'declined', reasonLife),
    V('重疾险', 'declined', reasonCi),
    V('医疗险', 'declined', `${c.name}医疗险拒保；社保外费用与后续治疗风险不可承保`),
    V('防癌险', 'declined', `${c.name}属防癌险直接责任范围，通常拒保`),
    V('意外险', 'standard', '意外险只承担意外责任，与既往恶性肿瘤无关，可标体'),
  ];
});

// 2. 原位癌 / 高级别上皮内瘤变
family('in_situ', '原位癌 / 癌前病变', isInSitu, (c) => {
  const treated = c.has(/术后|切除|锥切|EMR|ESD|治愈/);
  return [
    V('寿险', treated ? 'standard' : 'deferred', treated ? `${c.name}已完整切除、病理切缘阴性，寿险可标体` : `${c.name}未治疗前寿险延期至切除并病理确认`),
    V('重疾险', 'excluded', `${c.name}按轻症/原位癌责任处理，重疾险对同部位恶性肿瘤做除外或加费`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位肿瘤及并发症，其余责任可承保`),
    V('防癌险', 'deferred', `${c.name}防癌险延期至术后病理确认切缘阴性、复查无异常`),
    V('意外险', 'standard', '与意外责任无关，可标体'),
  ];
});

// 3. 交界性 / 低度恶性
family('borderline', '交界性肿瘤', isBorderline, (c) => [
  V('寿险', 'rated', `${c.name}生物学行为介于良恶性之间，寿险多按加费承保`),
  V('重疾险', 'excluded', `${c.name}重疾险对同部位肿瘤做除外，复发者延期`),
  V('医疗险', 'excluded', `${c.name}医疗险除外同部位肿瘤相关责任`),
  V('防癌险', 'deferred', `${c.name}防癌险需术后病理与复查资料，通常延期 1–2 年`),
  V('意外险', 'standard', '与意外责任无关，可标体'),
]);

// 4. 甲状腺结节
family('nodule_thyroid', '甲状腺结节', (c) => isNodule(c) && c.has(/甲状腺|TI-RADS|峡部|甲状腺叶/), (c) => {
  const high = (c.grade ?? 0) >= 4 || c.suspicious || c.has(/边界不清|形态不规则|微小钙化|纵横比|血流丰富|淋巴结/);
  const big = (c.sizeMm ?? 0) >= 10;
  const operated = c.has(/术后|切除|消融/);
  if (operated) {
    return [
      V('寿险', 'standard', `${c.name}已手术且病理良性，寿险可标体`),
      V('重疾险', 'standard', '病理明确良性、无复发，重疾险可标体'),
      V('医疗险', 'excluded', '医疗险通常除外甲状腺相关疾病（含复发结节）'),
      V('防癌险', 'standard', '病理良性者防癌险可标体'),
      V('意外险', 'standard', '与意外责任无关，可标体'),
    ];
  }
  if (high) {
    return [
      V('寿险', 'deferred', `${c.name}${c.grade ? ` TI-RADS ${c.grade} 类` : '影像可疑'}，寿险延期至穿刺或手术明确性质`),
      V('重疾险', 'deferred', `${c.name}影像可疑恶性，重疾险延期至 FNA / 术后病理排除甲状腺癌`),
      V('医疗险', 'deferred', `${c.name}医疗险延期，明确良性后按除外甲状腺疾病承保`),
      V('防癌险', 'deferred', `${c.name}防癌险延期至病理排除恶性`),
      V('意外险', 'standard', '意外险不受结节性质影响，可标体'),
    ];
  }
  const lvl = big ? 'rated' : 'standard';
  return [
    V('寿险', lvl, `${c.name}${big ? '直径≥10mm' : '直径<10mm'}、TI-RADS ${c.grade ?? '1–3'} 类、无恶性征象，寿险${big ? '小幅加费' : '可标体'}`),
    V('重疾险', 'excluded', `${c.name}重疾险通常除外甲状腺癌责任，结节越小越易争取`),
    V('医疗险', 'excluded', `${c.name}医疗险除外甲状腺疾病及其并发症`),
    V('防癌险', 'excluded', `${c.name}防癌险除外甲状腺癌责任`),
    V('意外险', 'standard', '与意外责任无关，可标体'),
  ];
});

// 5. 乳腺结节 / 乳腺增生
family('nodule_breast', '乳腺结节', (c) => isNodule(c) && c.has(/乳腺|BI-RADS|乳房/), (c) => {
  const high = (c.grade ?? 0) >= 4 || c.suspicious || c.has(/边界不清|形态不规则|血流|钙化|腋窝淋巴/);
  const operated = c.has(/术后|切除|活检/);
  if (operated && !high) {
    return [
      V('寿险', 'standard', `${c.name}已活检/切除且病理良性，寿险可标体`),
      V('重疾险', 'standard', '病理良性、复查无复发，重疾险可标体'),
      V('医疗险', 'excluded', '医疗险除外乳腺疾病相关责任'),
      V('防癌险', 'excluded', '防癌险除外乳腺癌责任'),
      V('意外险', 'standard', '与意外责任无关，可标体'),
    ];
  }
  if (high) {
    return [
      V('寿险', 'deferred', `${c.name}${c.grade ? ` BI-RADS ${c.grade} 类` : '影像可疑'}，寿险延期至穿刺/病理`),
      V('重疾险', 'deferred', `${c.name}重疾险延期至病理排除乳腺癌`),
      V('医疗险', 'deferred', `${c.name}医疗险延期，明确性质后按除外承保`),
      V('防癌险', 'deferred', `${c.name}防癌险延期至病理明确`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'standard', `${c.name} BI-RADS ${c.grade ?? '2–3'} 类、无恶性征象，寿险可标体`),
    V('重疾险', 'excluded', `${c.name}重疾险除外乳腺癌责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外乳腺疾病责任`),
    V('防癌险', 'excluded', `${c.name}防癌险除外乳腺癌责任`),
    V('意外险', 'standard', '与意外责任无关，可标体'),
  ];
});

// 6. 肺结节
family('nodule_lung', '肺结节', (c) => isNodule(c) && c.has(/肺|Lung-RADS|磨玻璃|实性结节/), (c) => {
  const g = c.grade ?? 0;
  const big = (c.sizeMm ?? 0) >= 8;
  const solid = c.has(/实性|混合|毛刺|分叶|胸膜牵拉/);
  const sized = (c.sizeMm ?? 0) > 0;
  // 只有「有尺寸、≤6mm、分级 1–2 类、无实性成分」才走低风险；
  // 连大小都没写的一句「肺结节」，核保上不能直接给标体。
  const lowRisk = sized && !big && !solid && g >= 1 && g <= 2;
  if (lowRisk) {
    return [
      V('寿险', 'standard', `${c.name}≤6mm、Lung-RADS ${g || '2'} 类、无恶性征象，寿险可标体`),
      V('重疾险', 'standard', '微小结节、随访稳定，重疾险可标体或仅除外肺癌'),
      V('医疗险', 'excluded', '医疗险除外肺部疾病及肺癌责任'),
      V('防癌险', 'excluded', '防癌险除外肺癌责任'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (g >= 4 || big || solid) {
    return [
      V('寿险', 'deferred', `${c.name}${big ? '≥8mm' : ''}${solid ? '、含实性成分' : ''}，寿险延期至复查稳定或术后病理`),
      V('重疾险', 'deferred', `${c.name}重疾险延期，随访 2 年无增大或术后良性再评估`),
      V('医疗险', 'deferred', `${c.name}医疗险延期，明确性质后按除外承保`),
      V('防癌险', 'deferred', `${c.name}防癌险延期至排除肺癌`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'rated', `${c.name}随访中，寿险多小幅加费`),
    V('重疾险', 'excluded', `${c.name}重疾险除外肺癌责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外肺部疾病责任`),
    V('防癌险', 'excluded', `${c.name}防癌险除外肺癌责任`),
    V('意外险', 'standard', '可标体'),
  ];
});

// 7. 其他部位结节（肝 / 肾 / 前列腺等）
family('nodule_other', '其他部位结节', isNodule, (c) => {
  const operated = c.has(/术后|切除|活检/);
  return [
    V('寿险', operated ? 'standard' : 'rated', `${c.name}${operated ? '已切除且病理良性，寿险可标体' : '未明确性质，寿险按加费或延期处理'}`),
    V('重疾险', 'excluded', `${c.name}重疾险除外同部位肿瘤责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位疾病责任`),
    V('防癌险', 'excluded', `${c.name}防癌险除外同部位恶性肿瘤责任`),
    V('意外险', 'standard', '与意外责任无关，可标体'),
  ];
});

// 8. 息肉
family('polyp', '息肉', isPolyp, (c) => {
  const removed = c.has(/已切除|切除术后|内镜下切除|EMR|ESD|钳除/);
  const malignant = c.has(/高级别|癌变|不典型增生|绒毛状/);
  const big = (c.sizeMm ?? 0) >= 10;
  if (malignant) {
    return [
      V('寿险', 'deferred', `${c.name}伴高级别上皮内瘤变，寿险延期至完整切除并复查`),
      V('重疾险', 'deferred', `${c.name}重疾险延期至病理排除癌变`),
      V('医疗险', 'excluded', `${c.name}医疗险除外同部位肿瘤责任`),
      V('防癌险', 'deferred', `${c.name}防癌险延期至病理明确`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (removed) {
    return [
      V('寿险', 'standard', `${c.name}已切除且病理良性，寿险可标体`),
      V('重疾险', 'standard', '病理良性、复查无复发，重疾险可标体'),
      V('医疗险', 'excluded', '医疗险除外同部位息肉及肿瘤责任'),
      V('防癌险', 'standard', '病理良性者可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', big ? 'rated' : 'standard', `${c.name}${big ? '直径≥10mm，寿险加费并建议切除' : '未切除但体积小，寿险可标体'}`),
    V('重疾险', 'excluded', `${c.name}重疾险除外同部位肠道/胃部肿瘤责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位息肉治疗费用`),
    V('防癌险', 'excluded', `${c.name}防癌险除外同部位恶性肿瘤责任`),
    V('意外险', 'standard', '可标体'),
  ];
});

// 9. 结石
family('stone', '结石', isStone, (c) => {
  const symptomatic = c.has(/绞痛|梗阻|积水|感染|发热|手术|碎石/);
  return [
    V('寿险', symptomatic ? 'rated' : 'standard', `${c.name}${symptomatic ? '伴梗阻/感染或已手术，寿险加费' : '无症状、肾功能正常，寿险可标体'}`),
    V('重疾险', symptomatic ? 'excluded' : 'standard', `${c.name}${symptomatic ? '重疾险除外同部位相关责任' : '重疾险可标体'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外结石及同部位疾病责任`),
    V('防癌险', 'standard', '结石本身不增加恶性肿瘤风险，可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 10. 囊肿
family('cyst', '囊肿', isCyst, (c) => {
  const complex = c.has(/复杂|分隔|实性成分|多囊|增大|感染/);
  const organ = c.has(/肾/) ? '肾' : c.has(/肝/) ? '肝' : c.has(/卵巢/) ? '卵巢' : c.has(/甲状腺/) ? '甲状腺' : '同部位';
  return [
    V('寿险', complex ? 'rated' : 'standard', `${c.name}${complex ? '结构复杂或增大，寿险加费' : '单纯囊肿、体积稳定，寿险可标体'}`),
    V('重疾险', complex ? 'excluded' : 'standard', `${c.name}${complex ? `重疾险除外${organ}相关肿瘤责任` : '重疾险可标体'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外${organ}囊肿及相关疾病责任`),
    V('防癌险', complex ? 'excluded' : 'standard', `${c.name}${complex ? '防癌险除外同部位恶性肿瘤' : '防癌险可标体'}`),
    V('意外险', 'standard', '可标体'),
  ];
});

// 11. 良性肿瘤
family('benign_tumor', '良性肿瘤', isBenignTumor, (c) => {
  const brain = c.has(/脑膜瘤|垂体瘤|听神经瘤|颅/);
  const removed = c.has(/术后|切除/);
  if (brain) {
    return [
      V('寿险', removed ? 'rated' : 'deferred', `${c.name}${removed ? '术后无神经功能缺损，寿险加费' : '未手术者寿险延期至术后评估'}`),
      V('重疾险', 'excluded', `${c.name}重疾险除外颅内肿瘤及神经系统责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外颅内疾病责任`),
      V('防癌险', 'deferred', `${c.name}防癌险需病理与复查资料，通常延期`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', removed ? 'standard' : 'rated', `${c.name}${removed ? '已切除、病理良性，寿险可标体' : '未切除者寿险按部位与体积加费'}`),
    V('重疾险', 'excluded', `${c.name}重疾险除外同部位肿瘤责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位肿瘤治疗费用`),
    V('防癌险', removed ? 'standard' : 'excluded', `${c.name}${removed ? '病理良性可标体' : '防癌险除外同部位恶性肿瘤'}`),
    V('意外险', 'standard', '可标体'),
  ];
});

// 12. 高血压
family('hypertension', '高血压', (c) => c.has(/高血压|血压升高/), (c) => {
  const g = c.grade ?? (c.has(/3\s*级|重度/) ? 3 : c.has(/2\s*级|中度/) ? 2 : 1);
  const controlled = c.has(/控制良好|稳定|达标|正常范围/);
  const damage = c.has(/心|脑|肾|眼底|蛋白尿|左室肥厚|并发症/);
  if (g >= 3 || damage) {
    return [
      V('寿险', 'declined', `${c.name}${g}级${damage ? '伴靶器官损害' : ''}，寿险通常拒保或大幅加费`),
      V('重疾险', 'declined', `${c.name}${g}级，重疾险拒保；控制后个别公司可加费`),
      V('医疗险', 'declined', `${c.name}医疗险拒保，高血压相关并发症风险过高`),
      V('防癌险', 'rated', `${c.name}防癌险与血压关系较弱，多按加费承保`),
      V('意外险', 'standard', '意外险一般不因高血压拒保，可标体'),
    ];
  }
  if (g === 2) {
    return [
      V('寿险', 'rated', `${c.name}2 级，寿险按血压水平加费（常见 +25~50 EM）`),
      V('重疾险', 'rated', `${c.name}2 级需加费，合并血脂/血糖异常者更严`),
      V('医疗险', 'excluded', `${c.name}医疗险除外心脑血管疾病责任`),
      V('防癌险', 'standard', '血压与恶性肿瘤无直接因果，可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', controlled ? 'standard' : 'rated', `${c.name}1 级${controlled ? '且控制达标，寿险可标体' : '未控制，寿险小幅加费'}`),
    V('重疾险', controlled ? 'standard' : 'rated', `${c.name}1 级${controlled ? '可标体' : '按加费处理'}`),
    V('医疗险', controlled ? 'excluded' : 'rated', `${c.name}医疗险${controlled ? '除外心脑血管责任' : '加费并除外心脑血管责任'}`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 13. 糖尿病 / 糖代谢异常
family('diabetes', '糖尿病 / 糖代谢异常', (c) => c.has(/糖尿病|糖耐量|空腹血糖|糖化血红蛋白|胰岛素抵抗/), (c) => {
  const t1 = c.has(/1\s*型|Ⅰ型|胰岛素依赖/);
  const comp = c.has(/并发症|肾病|视网膜|神经病变|足|酮症|冠心病|脑梗/);
  const good = !c.has(/控制不佳|未控制|酮症|并发症|肾病|视网膜|神经病变|足/);
  if (t1) {
    return [
      V('寿险', 'declined', `${c.name}1 型糖尿病依赖胰岛素，寿险通常拒保`),
      V('重疾险', 'declined', `1 型糖尿病重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'rated', `防癌险可个案加费`),
      V('意外险', 'standard', '意外险可标体，注意低血糖风险告知'),
    ];
  }
  if (comp) {
    return [
      V('寿险', 'declined', `已出现并发症，寿险拒保`),
      V('重疾险', 'declined', `合并并发症，重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'rated', `防癌险加费承保`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', good ? 'rated' : 'deferred', `${good ? '血糖达标、无并发症，寿险加费' : '血糖未达标，寿险延期至控制稳定'}`),
    V('重疾险', 'rated', `2 型糖尿病重疾险加费，并除外糖尿病并发症责任`),
    V('医疗险', 'excluded', `医疗险除外糖尿病及其并发症责任`),
    V('防癌险', 'standard', '糖尿病与恶性肿瘤无直接因果，可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 14. 甲状腺功能异常
family('thyroid_func', '甲状腺功能异常', (c) => c.has(/甲亢|甲减|甲状腺功能|桥本|TSH|T3|T4/), (c) => {
  const stable = c.has(/控制|稳定|正常|达标/);
  return [
    V('寿险', stable ? 'standard' : 'deferred', `${c.name}${stable ? '功能控制正常，寿险可标体' : '功能未控制，寿险延期'}`),
    V('重疾险', stable ? 'standard' : 'rated', `${c.name}${stable ? '可标体' : '重疾险加费'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外甲状腺疾病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 15. 乙肝 / 丙肝等病毒性肝炎
family('hepatitis', '病毒性肝炎', (c) => c.has(/乙肝|丙肝|病毒性肝炎|HBV|HCV|大三阳|小三阳|肝炎病毒/), (c) => {
  const cirrhosis = c.has(/肝硬化|失代偿|腹水|静脉曲张/);
  const active = c.has(/活动|复制|DNA\s*阳性|转氨酶升高|肝功能异常|大三阳/);
  const carrier = c.has(/携带|小三阳|DNA\s*阴性|肝功能正常/);
  if (cirrhosis) {
    return [
      V('寿险', 'declined', `${c.name}已进展为肝硬化，寿险拒保`),
      V('重疾险', 'declined', `${c.name}肝硬化重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'declined', `${c.name}肝癌风险显著升高，防癌险拒保`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (active) {
    return [
      V('寿险', 'deferred', `${c.name}病毒复制活跃，寿险延期至肝功能与 DNA 稳定`),
      V('重疾险', 'deferred', `${c.name}重疾险延期，稳定 6–12 个月后加费`),
      V('医疗险', 'deferred', `${c.name}医疗险延期，稳定后除外肝病责任`),
      V('防癌险', 'deferred', `${c.name}防癌险延期至稳定`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', carrier ? 'rated' : 'rated', `${c.name}肝功能正常、DNA 低复制，寿险加费（常见 +25~50 EM）`),
    V('重疾险', 'rated', `${c.name}重疾险加费，并除外肝癌责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外肝病及其并发症责任`),
    V('防癌险', 'excluded', `${c.name}防癌险除外肝癌责任`),
    V('意外险', 'standard', '可标体'),
  ];
});

// 16. 结核等其他感染
family('infection', '感染性疾病', isInfection, (c) => {
  const active = c.has(/活动|治疗中|阳性|未愈/);
  return [
    V('寿险', active ? 'deferred' : 'standard', `${c.name}${active ? '仍在治疗，寿险延期至疗程结束' : '已治愈，寿险可标体'}`),
    V('重疾险', active ? 'deferred' : 'standard', `${c.name}${active ? '延期' : '可标体'}`),
    V('医疗险', active ? 'deferred' : 'excluded', `${c.name}医疗险${active ? '延期' : '除外同部位感染复发责任'}`),
    V('防癌险', active ? 'deferred' : 'standard', `${c.name}${active ? '延期' : '可标体'}`),
    V('意外险', 'standard', '可标体'),
  ];
});

// 17. 心血管
family('cardio', '心血管疾病', isCardio, (c) => {
  const chd = c.has(/冠心病|心绞痛|心肌梗|支架|搭桥/);
  const arrhythmia = c.has(/心律失常|房颤|早搏|传导阻滞|室上速/);
  const congenital = c.has(/先心|房间隔|室间隔|动脉导管/);
  const repaired = c.has(/修补|封堵|术后/);
  if (chd) {
    return [
      V('寿险', 'declined', `${c.name}冠状动脉病变，寿险通常拒保；支架术后满 1 年可个案加费`),
      V('重疾险', 'declined', `${c.name}重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'standard', '与恶性肿瘤无直接关系，可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (congenital && repaired) {
    return [
      V('寿险', 'standard', `${c.name}已修补且心功能正常，寿险可标体`),
      V('重疾险', 'excluded', `${c.name}重疾险除外先天性心脏病相关责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外心脏疾病责任`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (arrhythmia) {
    return [
      V('寿险', 'rated', `${c.name}需评估类型与频率，寿险多按加费处理`),
      V('重疾险', 'rated', `${c.name}重疾险加费或除外心律失常相关责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外心脏疾病责任`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'rated', `${c.name}寿险按心功能分级加费`),
    V('重疾险', 'excluded', `${c.name}重疾险除外心脏相关重疾责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外心脏疾病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 18. 脑血管
family('cerebral', '脑血管疾病', isCerebral, (c) => {
  const recent = c.has(/近期|急性|半年|1\s*年内|2\s*年内/);
  return [
    V('寿险', recent ? 'declined' : 'rated', `${c.name}${recent ? '发病 2 年内寿险拒保' : '后遗症稳定者寿险大幅加费'}`),
    V('重疾险', recent ? 'declined' : 'deferred', `${c.name}重疾险${recent ? '拒保' : '延期至病情稳定 2 年以上'}`),
    V('医疗险', 'declined', `医疗险拒保`),
    V('防癌险', 'standard', '与恶性肿瘤无直接关系，可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 19. 肾脏
family('renal', '肾脏疾病', isRenal, (c) => {
  const ckd = c.grade ?? (c.has(/5\s*期|尿毒症|透析/) ? 5 : c.has(/4\s*期/) ? 4 : c.has(/3\s*期/) ? 3 : c.has(/2\s*期/) ? 2 : 1);
  const nephritis = c.has(/肾炎|IgA|肾病综合征/);
  const single = c.has(/单肾|肾切除|供肾/);
  if (ckd >= 4) {
    return [
      V('寿险', 'declined', `${c.name}CKD ${ckd} 期，寿险拒保`),
      V('重疾险', 'declined', `${c.name}CKD ${ckd} 期重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'rated', `防癌险可个案加费`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (ckd === 3) {
    return [
      V('寿险', 'rated', `${c.name}CKD 3 期，寿险大幅加费`),
      V('重疾险', 'excluded', `${c.name}重疾险除外终末期肾病责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外肾脏疾病及其并发症`),
      V('防癌险', 'rated', `${c.name}防癌险按肾功能加费`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (nephritis || ckd === 2) {
    return [
      V('寿险', 'rated', `${c.name}肾功能轻度受损，寿险加费`),
      V('重疾险', 'excluded', `${c.name}重疾险除外终末期肾病责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外肾脏疾病责任`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (single) {
    return [
      V('寿险', 'standard', `${c.name}单肾功能正常，寿险可标体`),
      V('重疾险', 'standard', '可标体'),
      V('医疗险', 'excluded', '医疗险除外肾脏疾病责任'),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'standard', `${c.name}肾功能正常，寿险可标体`),
    V('重疾险', 'standard', '可标体'),
    V('医疗险', 'excluded', '医疗险除外肾脏疾病责任'),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 20. 肝脏（非病毒）
family('liver', '肝脏疾病', isLiver, (c) => {
  const cirrhosis = c.has(/肝硬化|失代偿|腹水/);
  const fatty = c.has(/脂肪肝/);
  const enzyme = c.has(/转氨酶|ALT|AST|肝功能异常/);
  if (cirrhosis) {
    return [
      V('寿险', 'declined', `${c.name}肝硬化，寿险拒保`),
      V('重疾险', 'declined', `${c.name}重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'declined', `${c.name}防癌险拒保`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (fatty) {
    return [
      V('寿险', 'standard', `${c.name}轻度脂肪肝、肝功能正常，寿险可标体`),
      V('重疾险', 'standard', '可标体'),
      V('医疗险', 'excluded', '医疗险除外肝脏疾病责任'),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (enzyme) {
    return [
      V('寿险', 'deferred', `${c.name}转氨酶升高，寿险延期至复查正常`),
      V('重疾险', 'deferred', `${c.name}重疾险延期至肝功能恢复`),
      V('医疗险', 'deferred', `${c.name}医疗险延期，恢复后除外肝病责任`),
      V('防癌险', 'deferred', `${c.name}防癌险延期`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'rated', `${c.name}寿险按肝功能与病因加费`),
    V('重疾险', 'excluded', `${c.name}重疾险除外肝病相关责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外肝病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 21. 血液
family('blood', '血液系统疾病', isBlood, (c) => {
  const severe = c.has(/再障|白血病|骨髓增生|溶血|血友病|重型|重度/);
  const mild = c.has(/轻度|缺铁|轻度贫血/);
  if (severe) {
    return [
      V('寿险', 'declined', `${c.name}血液系统重症，寿险拒保`),
      V('重疾险', 'declined', `${c.name}重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'deferred', `${c.name}防癌险需骨髓资料，通常延期`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', mild ? 'standard' : 'rated', `${c.name}${mild ? '轻度贫血、病因明确，寿险可标体' : '寿险加费并复查'}`),
    V('重疾险', mild ? 'standard' : 'excluded', `${c.name}${mild ? '可标体' : '重疾险除外血液病责任'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外血液系统疾病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 22. 风湿免疫
family('immune', '风湿免疫疾病', isImmune, (c) => {
  const lupus = c.has(/狼疮/);
  const severe = c.has(/重度|活动期|脏器|肾|肺|神经/);
  return [
    V('寿险', lupus ? 'declined' : severe ? 'deferred' : 'rated', `${c.name}${lupus ? '系统性红斑狼疮寿险多拒保' : severe ? '活动期寿险延期' : '寿险加费'}`),
    V('重疾险', lupus ? 'declined' : 'excluded', `${c.name}${lupus ? '重疾险拒保' : '重疾险除外相关重疾责任'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外该病及并发症责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 23. 神经 / 精神
family('neuro', '神经精神疾病', isNeuroPsych, (c) => {
  const psychosis = c.has(/精神分裂|双相|躁狂|妄想|自杀|重度抑郁/);
  const epilepsy = c.has(/癫痫/);
  const stable = c.has(/稳定|控制|缓解|无发作/);
  if (psychosis) {
    return [
      V('寿险', 'declined', `${c.name}重性精神疾病，寿险拒保`),
      V('重疾险', 'declined', `${c.name}重疾险拒保`),
      V('医疗险', 'declined', `医疗险拒保`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'declined', `${c.name}意外风险与自伤风险高，意外险多拒保`),
    ];
  }
  if (epilepsy) {
    return [
      V('寿险', stable ? 'rated' : 'declined', `${c.name}${stable ? '无发作 2 年以上，寿险加费' : '发作频繁，寿险拒保'}`),
      V('重疾险', stable ? 'excluded' : 'declined', `${c.name}${stable ? '重疾险除外癫痫相关责任' : '拒保'}`),
      V('医疗险', 'excluded', `${c.name}医疗险除外癫痫及神经系统疾病责任`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'rated', `${c.name}意外险按发作频率加费`),
    ];
  }
  return [
    V('寿险', stable ? 'standard' : 'rated', `${c.name}${stable ? '病情稳定，寿险可标体' : '寿险加费'}`),
    V('重疾险', stable ? 'standard' : 'excluded', `${c.name}${stable ? '可标体' : '重疾险除外相关责任'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外该病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 24. 眼耳鼻喉
family('eye_ent', '眼耳鼻喉疾病', isEyeEnt, (c) => {
  const glaucoma = c.has(/青光眼/);
  const severe = c.has(/视网膜脱落|突聋|重度|失明/);
  return [
    V('寿险', severe ? 'rated' : 'standard', `${c.name}${severe ? '寿险小幅加费' : '寿险可标体'}`),
    V('重疾险', severe ? 'excluded' : 'standard', `${c.name}${severe ? '重疾险除外失明/失聪责任' : '可标体'}`),
    V('医疗险', glaucoma || severe ? 'excluded' : 'standard', `${c.name}${glaucoma || severe ? '医疗险除外该部位疾病责任' : '医疗险可标体'}`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 25. 骨关节
family('bone', '骨与关节疾病', isBone, (c) => {
  const fracture = c.has(/骨折/);
  const healing = c.has(/愈合|恢复|术后/);
  if (fracture) {
    return [
      V('寿险', healing ? 'standard' : 'deferred', `${c.name}${healing ? '已愈合、无功能障碍，寿险可标体' : '未愈合，寿险延期'}`),
      V('重疾险', healing ? 'standard' : 'deferred', `${c.name}${healing ? '可标体' : '延期至愈合'}`),
      V('医疗险', healing ? 'excluded' : 'deferred', `${c.name}医疗险${healing ? '除外同部位骨折责任' : '延期'}`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'standard', `${c.name}无神经压迫症状，寿险可标体`),
    V('重疾险', 'excluded', `${c.name}重疾险除外瘫痪/关节置换责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位手术与治疗费用`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 26. 妇科 / 乳腺良性
family('gyn', '妇科疾病', isGyn, (c) => {
  const fibroid = c.has(/子宫肌瘤/);
  const ovarian = c.has(/卵巢|巧克力囊肿|畸胎瘤/);
  const cervix = c.has(/宫颈|CIN|HPV/);
  if (cervix) {
    return [
      V('寿险', 'standard', `${c.name}宫颈细胞学正常者寿险可标体`),
      V('重疾险', 'excluded', `${c.name}重疾险除外宫颈癌责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外宫颈疾病责任`),
      V('防癌险', 'excluded', `${c.name}防癌险除外宫颈癌责任`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (fibroid || ovarian) {
    return [
      V('寿险', 'standard', `${c.name}良性、体积稳定，寿险可标体`),
      V('重疾险', 'excluded', `${c.name}重疾险除外同部位肿瘤责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外同部位手术与治疗费用`),
      V('防癌险', 'excluded', `${c.name}防癌险除外同部位恶性肿瘤责任`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'standard', `${c.name}寿险可标体`),
    V('重疾险', 'standard', '可标体'),
    V('医疗险', 'excluded', `${c.name}医疗险除外该妇科疾病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 27. 儿科 / 先天
family('pediatric', '儿童与先天性疾病', isPediatric, (c) => {
  const severe = c.has(/先天|发育迟缓|自闭|脑瘫|染色体/);
  return [
    V('寿险', severe ? 'deferred' : 'standard', `${c.name}${severe ? '寿险延期至专科评估' : '寿险可标体'}`),
    V('重疾险', severe ? 'declined' : 'standard', `${c.name}${severe ? '重疾险拒保或除外' : '可标体'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外该病及并发症责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 28. 手术史
family('surgery', '手术史', isSurgeryHistory, (c) => {
  const benign = c.has(/阑尾|胆囊|疝|剖宫产|良性|结石/);
  return [
    V('寿险', benign ? 'standard' : 'rated', `${c.name}${benign ? '良性手术、恢复良好，寿险可标体' : '寿险按原发病加费'}`),
    V('重疾险', benign ? 'standard' : 'excluded', `${c.name}${benign ? '可标体' : '重疾险按原发病除外'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位再次手术费用`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 29. 外伤
family('trauma', '外伤', isTrauma, (c) => {
  const healed = c.has(/愈合|恢复|无后遗|痊愈/);
  return [
    V('寿险', healed ? 'standard' : 'deferred', `${c.name}${healed ? '已愈、无功能障碍，寿险可标体' : '寿险延期至愈合'}`),
    V('重疾险', healed ? 'standard' : 'deferred', `${c.name}${healed ? '可标体' : '延期'}`),
    V('医疗险', healed ? 'excluded' : 'deferred', `${c.name}医疗险${healed ? '除外同部位外伤治疗' : '延期'}`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'rated', `${c.name}意外险按遗留功能障碍程度评估`),
  ];
});

// 30. 检验指标异常
family('lab', '检验指标异常', isLabFinding, (c) => {
  const tumorMarker = c.has(/肿瘤标志物|CEA|AFP|CA125|CA199|PSA|NSE|CYFRA/);
  const liver = c.has(/转氨酶|ALT|AST|胆红素/);
  const lipid = c.has(/血脂|胆固醇|甘油三酯/);
  if (tumorMarker) {
    return [
      V('寿险', 'deferred', `${c.name}需复查排除肿瘤，寿险延期`),
      V('重疾险', 'deferred', `${c.name}重疾险延期至复查正常或查明原因`),
      V('医疗险', 'deferred', `${c.name}医疗险延期`),
      V('防癌险', 'deferred', `${c.name}防癌险延期，复查正常后可标体`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (lipid) {
    return [
      V('寿险', 'standard', `${c.name}单纯血脂异常，寿险可标体或小幅加费`),
      V('重疾险', 'standard', '可标体'),
      V('医疗险', 'excluded', '医疗险除外心脑血管疾病责任'),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (liver) {
    return [
      V('寿险', 'deferred', `${c.name}寿险延期至复查正常`),
      V('重疾险', 'deferred', `${c.name}重疾险延期`),
      V('医疗险', 'deferred', `${c.name}医疗险延期`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'rated', `${c.name}寿险按异常程度加费或延期`),
    V('重疾险', 'excluded', `${c.name}重疾险按关联疾病除外`),
    V('医疗险', 'excluded', `${c.name}医疗险除外关联疾病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 31. 影像发现
family('imaging', '影像检查发现', isImagingFinding, (c) => [
  V('寿险', 'deferred', `${c.name}性质未明，寿险延期至明确诊断`),
  V('重疾险', 'deferred', `${c.name}重疾险延期至明确诊断`),
  V('医疗险', 'deferred', `${c.name}医疗险延期至明确诊断`),
  V('防癌险', 'deferred', `${c.name}防癌险延期至排除恶性`),
  V('意外险', 'standard', '可标体'),
]);

// 32. 症状体征
family('symptom', '症状与体征', isSymptom, (c) => [
  V('寿险', 'deferred', `${c.name}尚未明确诊断，寿险延期至查明病因`),
  V('重疾险', 'deferred', `${c.name}重疾险延期至明确诊断`),
  V('医疗险', 'deferred', `${c.name}医疗险延期至明确诊断`),
  V('防癌险', 'deferred', `${c.name}防癌险延期`),
  V('意外险', 'standard', '可标体'),
]);

// 33. 炎症 / 溃疡（消化、泌尿、皮肤等）
family('inflammation', '炎症性疾病', isInflammation, (c) => {
  const chronic = c.has(/慢性|反复|复发/);
  const ibd = c.has(/克罗恩|溃疡性结肠炎/);
  const ulcer = c.has(/溃疡/);
  if (ibd) {
    return [
      V('寿险', 'rated', `${c.name}炎症性肠病，寿险加费`),
      V('重疾险', 'excluded', `${c.name}重疾险除外肠道相关重疾责任`),
      V('医疗险', 'excluded', `${c.name}医疗险除外肠道疾病及手术费用`),
      V('防癌险', 'excluded', `${c.name}防癌险除外结直肠癌责任`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (ulcer) {
    return [
      V('寿险', chronic ? 'rated' : 'standard', `${c.name}${chronic ? '反复发作，寿险加费' : '已治愈，寿险可标体'}`),
      V('重疾险', c.has(/胃/) ? 'excluded' : 'standard', `${c.name}${c.has(/胃/) ? '重疾险除外胃癌责任' : '可标体'}`),
      V('医疗险', 'excluded', `${c.name}医疗险除外同部位溃疡及并发症`),
      V('防癌险', c.has(/胃|肠/) ? 'excluded' : 'standard', `${c.name}${c.has(/胃|肠/) ? '防癌险除外消化道癌责任' : '可标体'}`),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', chronic ? 'rated' : 'standard', `${c.name}${chronic ? '慢性反复，寿险加费' : '急性期治愈，寿险可标体'}`),
    V('重疾险', chronic ? 'excluded' : 'standard', `${c.name}${chronic ? '重疾险除外同部位相关责任' : '可标体'}`),
    V('医疗险', 'excluded', `${c.name}医疗险除外同部位炎症复发治疗`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// 34. 代谢（含甲功以外的内分泌）
family('metabolic', '内分泌与代谢疾病', isMetabolic, (c) => {
  const gout = c.has(/尿酸|痛风/);
  const obesity = c.has(/肥胖|体重指数|BMI/);
  if (gout) {
    return [
      V('寿险', 'rated', `${c.name}血尿酸升高，寿险按数值加费`),
      V('重疾险', 'rated', `${c.name}重疾险加费，合并痛风石者更严`),
      V('医疗险', 'excluded', `${c.name}医疗险除外痛风及关节病变责任`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  if (obesity) {
    return [
      V('寿险', 'rated', `${c.name}寿险按 BMI 加费（BMI≥30 更严）`),
      V('重疾险', 'rated', `${c.name}重疾险加费`),
      V('医疗险', 'excluded', `${c.name}医疗险除外肥胖相关代谢疾病责任`),
      V('防癌险', 'standard', '可标体'),
      V('意外险', 'standard', '可标体'),
    ];
  }
  return [
    V('寿险', 'rated', `${c.name}寿险按激素水平与并发症加费`),
    V('重疾险', 'standard', '可标体或小幅加费'),
    V('医疗险', 'excluded', `${c.name}医疗险除外内分泌疾病责任`),
    V('防癌险', 'standard', '可标体'),
    V('意外险', 'standard', '可标体'),
  ];
});

// ── 兜底：按系统给出可解释的口径，不硬凑标体 ─────────────────────────

function fallback(c: Ctx): ProductVerdict[] {
  const sys = c.cat || '该系统';
  return [
    V('寿险', 'rated', `${c.name}（${sys}）需按病程与治疗状态个案评估，寿险多按加费处理`),
    V('重疾险', 'excluded', `${c.name}重疾险除外同系统相关重疾责任`),
    V('医疗险', 'excluded', `${c.name}医疗险除外${sys}疾病及其并发症责任`),
    V('防癌险', 'standard', '与恶性肿瘤无直接因果，可标体'),
    V('意外险', 'standard', '与意外责任无关，可标体'),
  ];
}

// ── 关注点与资料：按病类给，不看模板句 ───────────────────────────────

const FOCUS: Record<string, string[]> = {
  malignant: ['病理类型与分化程度', 'TNM 分期 / 是否转移', '治疗方式与结束时间', '末次复查是否复发'],
  in_situ: ['是否完整切除、切缘阴性', '病理分级', '术后复查情况'],
  borderline: ['病理核分裂与侵袭性', '是否完整切除', '复发史'],
  nodule_thyroid: ['TI-RADS 分类与直径', '边界 / 钙化 / 血流', '是否穿刺或手术、病理结果', '甲功是否正常'],
  nodule_breast: ['BI-RADS 分类与直径', '是否活检及病理', '腋窝淋巴结', '家族史'],
  nodule_lung: ['结节大小与密度（磨玻璃/实性）', 'Lung-RADS 分类', '随访是否增大', '吸烟史'],
  nodule_other: ['部位、大小与形态', '是否病理明确', '随访变化'],
  polyp: ['部位、大小与数量', '病理是否伴不典型增生', '是否内镜下切除', '家族性息肉病史'],
  stone: ['部位、大小', '有无梗阻 / 积水 / 感染', '是否碎石或手术'],
  cyst: ['部位、大小', '是否单纯性', '有无分隔 / 实性成分', '随访变化'],
  benign_tumor: ['部位与大小', '病理结果', '是否完整切除', '有无压迫症状'],
  hypertension: ['分级与病程', '是否规律服药、血压是否达标', '有无心脑肾眼底损害'],
  diabetes: ['分型与病程', '糖化血红蛋白是否达标', '有无并发症', '是否胰岛素治疗'],
  thyroid_func: ['甲功是否控制在正常范围', '是否合并结节', '用药依从性'],
  hepatitis: ['乙肝两对半 / HCV RNA', '肝功能与 DNA 载量', '有无肝硬化', '是否抗病毒治疗'],
  infection: ['是否活动期', '疗程是否结束', '复查是否转阴'],
  cardio: ['具体诊断与心功能分级', '是否手术 / 支架', '近 1 年是否发作', '用药情况'],
  cerebral: ['发病时间与部位', '有无后遗症', '复发风险因素控制情况'],
  renal: ['CKD 分期 / eGFR', '尿蛋白定量', '是否透析', '血压控制'],
  liver: ['肝功能指标', '病因（脂肪肝/酒精/药物）', '有无肝硬化', '饮酒史'],
  blood: ['血常规三系数值', '骨髓穿刺结果', '是否输血依赖'],
  immune: ['疾病活动度', '脏器受累情况', '激素 / 免疫抑制剂用量'],
  neuro: ['诊断与发作频率', '末次发作时间', '是否规律服药', '有无自伤史'],
  eye_ent: ['视力 / 听力受损程度', '是否手术', '是否影响日常生活'],
  bone: ['部位与程度', '是否手术', '有无神经压迫或功能障碍'],
  gyn: ['部位、大小', '良恶性证据（病理/影像）', '月经与生育计划'],
  pediatric: ['是否先天、是否手术矫正', '生长发育评估', '专科随访记录'],
  surgery: ['手术名称与时间', '原发病性质', '术后恢复情况'],
  trauma: ['受伤时间与部位', '是否遗留功能障碍', '是否涉及伤残鉴定'],
  lab: ['异常指标与倍数', '复查是否恢复', '是否查明病因'],
  imaging: ['影像报告原始描述', '是否进一步检查', '随访结论'],
  symptom: ['症状持续时间', '是否已就诊、诊断', '相关检查结果'],
  inflammation: ['急/慢性与病程', '是否规范治疗、是否复发', '病理（如取过）'],
  metabolic: ['指标数值与病程', '是否用药、是否达标', '并发症'],
};

const DOCS: Record<string, string[]> = {
  malignant: ['病理报告（含分型、分级）', '出院小结与治疗记录', '最近一次复查 / 影像', '肿瘤标志物'],
  in_situ: ['病理报告与切缘情况', '手术记录', '术后复查报告'],
  borderline: ['病理报告', '手术记录', '复查影像'],
  nodule_thyroid: ['甲状腺超声（含 TI-RADS）', '甲功化验', '穿刺病理（如有）'],
  nodule_breast: ['乳腺超声 / 钼靶（含 BI-RADS）', '穿刺或手术病理', '复查报告'],
  nodule_lung: ['胸部 CT 报告与片子', '历次随访对比', '病理（如手术）'],
  nodule_other: ['影像报告', '病理（如有）', '随访记录'],
  polyp: ['内镜报告与病理', '切除记录', '复查内镜'],
  stone: ['超声 / CT 报告', '肾功能与尿常规', '碎石或手术记录'],
  cyst: ['超声 / CT 报告', '穿刺或手术病理（如有）'],
  benign_tumor: ['病理报告', '手术记录', '复查影像'],
  hypertension: ['近 3 个月血压记录', '心电图 / 心脏超声', '肾功能与尿常规'],
  diabetes: ['空腹血糖、糖化血红蛋白', '并发症筛查（眼底、尿微量白蛋白）', '用药清单'],
  thyroid_func: ['甲功五项', '甲状腺超声', '用药记录'],
  hepatitis: ['乙肝两对半 / HCV RNA', '肝功能与 HBV-DNA', '肝脏超声 / 弹性检测'],
  infection: ['诊断证明', '疗程记录', '复查阴性报告'],
  cardio: ['心电图 / 心脏超声', '冠脉造影或支架记录', '心功能分级'],
  cerebral: ['头颅 CT / MRI', '出院小结', '复查与用药记录'],
  renal: ['肾功能与 eGFR', '尿蛋白定量', '肾脏超声'],
  liver: ['肝功能', '肝脏超声 / 弹性检测', '肝炎病毒筛查'],
  blood: ['血常规', '骨髓报告（如有）', '铁代谢 / 溶血筛查'],
  immune: ['诊断证明与活动度评分', '免疫指标', '用药记录'],
  neuro: ['专科诊断与病历', '发作记录', '用药与复查'],
  eye_ent: ['视力 / 听力检查', '手术记录', '专科随访'],
  bone: ['影像报告', '手术记录', '功能评估'],
  gyn: ['妇科超声', '宫颈细胞学 / HPV', '病理（如有）'],
  pediatric: ['出生记录', '专科诊断与随访', '发育评估'],
  surgery: ['手术记录', '术后病理', '出院小结'],
  trauma: ['急诊与住院记录', '影像报告', '伤残鉴定（如有）'],
  lab: ['异常指标原始报告', '复查报告', '相关影像或专科诊断'],
  imaging: ['影像报告原件', '增强 / 复查结论', '专科意见'],
  symptom: ['门诊病历', '相关检查报告', '诊断证明（如有）'],
  inflammation: ['门诊 / 住院病历', '内镜或影像', '病理（如有）'],
  metabolic: ['生化全套', '激素水平', '用药与复查'],
};

/** 取某险种的口径：年金 / 其他险种按寿险口径（身故责任同源） */
export function verdictForProduct(prof: DiseaseProfile, product: string): ProductVerdict {
  const key = product === '年金险' || product === '其他险种' ? '寿险' : product;
  return prof.verdicts.find((v) => v.product === key) ?? prof.verdicts[0];
}

/** 把病种意见库的一行拆成五险种结论 */
function rowToVerdicts(row: Row): ProductVerdict[] {
  const items: Item[] = [row.life, row.ci, row.med, row.ca, row.acc];
  return items.map((it, i) => ({ product: KB_PRODUCTS[i], tier: it[0], reason: it[1], rate: it[2] }));
}

/** 主入口：病种意见库优先，未收录的病种再走病类规则 */
export function diseaseProfile(d: Pick<IUwDisease, 'name' | 'category' | 'summary' | 'advice'>): DiseaseProfile {
  const c = parseCtx(d);
  // 「模板生成的条目」：旧版模板句、或已被迁移重写为本引擎产出的建议文本
  const template = /的关键在于/.test(d.advice || '')
    || /属[\u4e00-\u9fa5]{2,8}系统范畴/.test(d.summary || '')
    || (d.advice || '').startsWith('核保关注：');

  // ① 病种级意见（人工整理）：同一系统里不同病种各有各的结论
  const op = opinionFor(c.name);
  if (op) {
    const row = typeof op.row === 'function' ? op.row(c) : op.row;
    return {
      family: op.id,
      familyLabel: op.label,
      label: op.label,
      source: 'disease',
      template,
      focus: op.focus,
      docs: op.docs,
      verdicts: rowToVerdicts(row),
      note: `已按「${op.label}」的病种口径给出结论；若已穿刺、手术，或报告里有具体分级 / 尺寸，以病理与检查数值为准。加费幅度为行业常见区间，最终以保险公司核保结论为准。`,
      review: op.review,
    };
  }

  // ② 病类规则兜底：可以粗，但必须说清看什么、凭什么
  const hit = FAMILIES.find((f) => f.match(c));
  const familyId = hit?.id ?? 'other';
  const familyLabel = hit?.label ?? (c.cat || '其他疾病');
  const verdicts = hit ? hit.build(c) : fallback(c);
  const focus = FOCUS[familyId] ?? ['诊断是否明确', '当前治疗与用药', '有无并发症', '最近复查结果'];
  const docs = DOCS[familyId] ?? ['诊断证明', '门诊 / 住院病历', '近期复查报告', '用药清单'];
  const note = template
    ? `本条为 ICD 病名级口径（${familyLabel}），未含具体分期、分级与病理。实际核保须按客户的检查数值与治疗状态逐项核对，信息不足时应延期或转人工。`
    : `以上为${familyLabel}的通行口径，个体结论仍以客户的病理、分期与复查资料为准。`;
  return { family: familyId, familyLabel, label: familyLabel, source: 'family', template, focus, docs, verdicts, note };
}
