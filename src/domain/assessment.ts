// 核保评估引擎：本地规则初评 + AI prompt 构造 / 输出解析（**纯领域层，零 IO**）。
//
// 评估三段式（services/aiAssess.ts 编排，这里只做可单测的纯函数）：
//   ① 本地检索命中（IO 由 services 做，输入是 evidence 条目）
//   ② 规则初评：命中条目 advice 文本 × 险种 / 严重度 / 保额 → 结论档位 + 置信度 + 理由
//   ③ 可选 AI 增强：构造 prompt，解析约定 JSON 输出；失败回退本地初评
//
// EXPORTS: UwEvidence, LocalAssessment, assessLocally, buildAssessPrompt, parseAiAssessment,
//          CONCLUSION_BY_TEXT, splitKeywords, compareProducts, ProductComparison

import type { IUwCase, IUwDisease, UwConclusion, UwConfidence, ApplyProduct } from '@/data/types';
import { CONCLUSION_META } from '@/data/types';
import { diseaseProfile, verdictForProduct } from '@/domain/diseaseProfile';

/** 一条证据：命中的知识库条目 + 匹配到的关键词 */
export interface UwEvidence {
  id: string;
  name: string;
  category: string;
  summary: string;
  advice: string;
  keyword: string;
}

export interface LocalAssessment {
  conclusion: UwConclusion;
  confidence: UwConfidence;
  summary: string;
  reasons: string[];
  evidence: UwEvidence[];
  localHits: number;
}

/** 文本 → 结论档位的映射词（知识库 advice 的措辞以这些词为准） */
const CONCLUSION_BY_TEXT: { words: string[]; conclusion: UwConclusion }[] = [
  { words: ['拒保', '不接受投保', '不接受承保'], conclusion: 'declined' },
  { words: ['延期', '推迟承保', '暂缓'], conclusion: 'deferred' },
  { words: ['除外', '责任免除', '免除该责任'], conclusion: 'excluded' },
  { words: ['加费', '增加保费', '额外保费', 'EM大于', '评点'], conclusion: 'rated' },
  { words: ['标准体', '标体', '正常承保', '一般可标准'], conclusion: 'standard' },
  { words: ['优选', '优惠体'], conclusion: 'preferred' },
];

/** 从一段 advice 文本里识别结论档位（识别不出返回 null） */
function conclusionFromAdvice(text: string): UwConclusion | null {
  for (const { words, conclusion } of CONCLUSION_BY_TEXT) {
    for (const w of words) {
      if (text.includes(w)) return conclusion;
    }
  }
  return null;
}

/** 案例文本按顿号/逗号/分号/空白拆关键词（并发症等自由文本拆词后逐个检索） */
export function splitKeywords(text: string): string[] {
  return text
    .split(/[、,，;；\s/()（）]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

/** 各险种对同一疾病的严格度基线（决定 advice 文本与险种不一致时怎么修正） */
const PRODUCT_STRICTNESS: Record<string, number> = {
  '医疗险': 1, '重疾险': 0, '寿险': -1, '意外险': -2, '年金险': -2, '其他险种': 0,
};

/** 严重度修正：中度 / 重度比 advice 默认口径更严 */
function severityShift(severity: string): number {
  if (severity === '中度') return 1;
  if (severity === '重度') return 2;
  return 0;
}

/** 保额修正：高保额（≥50 万分即 50 万元）再加一档风险 */
function amountShift(applyAmountFen: number): number {
  return applyAmountFen >= 5_000_000 ? 1 : 0;
}

const ORDERED: UwConclusion[] = ['preferred', 'standard', 'rated', 'excluded', 'deferred', 'declined', 'manual'];

function shiftConclusion(c: UwConclusion, delta: number): UwConclusion {
  if (c === 'manual') return c;
  const idx = ORDERED.indexOf(c);
  return ORDERED[Math.min(Math.max(0, idx + delta), ORDERED.length - 2)];
}

/**
 * 本地规则初评：
 * - 主诊断在知识库命中 → 以最优命中的 advice 档位为基线，按险种严格度 / 严重度 / 保额修正
 * - 只命中并发症等次要关键词 → 档位基于次要命中，置信度降为「中」
 * - 零命中 → 结论 manual（建议人工 / 大模型），置信度低
 */
export function assessLocally(
  kase: IUwCase,
  primaryHits: IUwDisease[],
  secondaryHits: IUwDisease[],
): LocalAssessment {
  const evidence: UwEvidence[] = [];
  const reasons: string[] = [];
  let conclusion: UwConclusion = 'manual';
  let confidence: UwConfidence = '低';

  const productStrict = PRODUCT_STRICTNESS[kase.apply_product] ?? 0;

  if (primaryHits.length > 0) {
    const best = primaryHits[0];
    // 病种级口径优先：ICD 批量落库的条目原文是统一模板，直接按文本定档会把
    // 甲状腺结节和甲状腺癌判成同一个结论，这里改由病类 + 要素推出专属档位。
    const prof = diseaseProfile(best);
    const pv = prof.template ? verdictForProduct(prof, kase.apply_product) : null;
    const base = pv ? pv.tier : conclusionFromAdvice(`${best.advice} ${best.summary}`);
    conclusion = base ?? 'manual';
    confidence = base ? (prof.template ? '中' : '中') : '低';
    if (pv) {
      reasons.push(`按病种口径（${prof.familyLabel}）：${pv.reason}`);
      reasons.push(`关注：${prof.focus.slice(0, 3).join('、')}`);
    } else {
      reasons.push(`知识库「${best.name}」：${best.advice || best.summary || '（无建议文本）'}`);
    }
    evidence.push(toEvidence(best, kase.disease_name));
    if (base) {
      // 病种口径已按险种分别定档，不再叠加险种严格度，只保留严重度与保额修正
      const prodShift = pv ? 0 : productStrict;
      const shift = prodShift + severityShift(kase.severity) + amountShift(kase.apply_amount);
      if (shift !== 0) {
        const before = CONCLUSION_META[conclusion].label;
        conclusion = shiftConclusion(conclusion, shift);
        const parts: string[] = [];
        if (prodShift > 0) parts.push(`${kase.apply_product}对该类疾病审核更严`);
        if (prodShift < 0) parts.push(`${kase.apply_product}对该类疾病相对宽松`);
        if (severityShift(kase.severity) > 0) parts.push(`严重程度「${kase.severity}」较默认口径更重`);
        if (amountShift(kase.apply_amount) > 0) parts.push('申请保额 ≥ 50 万，保额越高核保越谨慎');
        reasons.push(`按${parts.join('，')}修正：${before} → ${CONCLUSION_META[conclusion].label}`);
      }
    }
    for (const d of primaryHits.slice(1, 4)) evidence.push(toEvidence(d, kase.disease_name));
  } else if (secondaryHits.length > 0) {
    // 主诊断零命中，但并发症 / 家族史 / 病程关键词有命中
    conclusion = 'manual';
    confidence = '低';
    reasons.push(`知识库未直接命中「${kase.disease_name}」，但相关关键词命中：${secondaryHits.slice(0, 3).map((d) => d.name).join('、')}`);
    for (const d of secondaryHits.slice(0, 4)) evidence.push(toEvidence(d, d.name));
  } else {
    reasons.push(`知识库未命中「${kase.disease_name}」，建议换用规范疾病名或使用大模型分析`);
  }

  // 风险因子补充理由（不改变档位，只补充解释）
  if (kase.smoking === '经常') reasons.push('经常吸烟：寿险 / 重疾 / 医疗核保均为不利因子');
  if (kase.drinking === '经常') reasons.push('经常饮酒：肝相关核保为不利因子');
  if (kase.treatment_status === '治疗中') reasons.push('仍在治疗中：多数公司会先延期观察，痊愈 6-12 个月后再评估更稳');
  if (kase.complications.trim()) reasons.push(`合并情况：${kase.complications.trim()}（已在检索中一并考量）`);

  if (conclusion === 'manual') {
    reasons.push('本地规则无法给出确定档位，建议人工核保或配置大模型后重新评估');
  }

  const summary = conclusion === 'manual'
    ? `「${kase.disease_name}」投保${kase.apply_product}：本地规则暂无法定档，建议人工复核`
    : `「${kase.disease_name}」投保${kase.apply_product}：参考结论「${CONCLUSION_META[conclusion].label}」（${confidence}置信）`;

  return { conclusion, confidence, summary, reasons, evidence, localHits: primaryHits.length + secondaryHits.length };
}

function toEvidence(d: IUwDisease, keyword: string): UwEvidence {
  return { id: d.id, name: d.name, category: d.category, summary: d.summary, advice: d.advice, keyword };
}

// ── 一病多险种对比（纯计算：同一疾病在不同险种下的参考档位）────────────

/** 对比用险种（与 IUwCase.apply_product 同口径，按核保体验排序） */
export const COMPARE_PRODUCTS: ApplyProduct[] = ['重疾险', '医疗险', '寿险', '意外险'];

export interface ProductComparison {
  product: ApplyProduct;
  conclusion: UwConclusion;
  /** 该险种相对主险种是否更严（level 越大越严） */
  delta: number;
}

/**
 * 同一疾病在多个险种下的参考档位。
 * 输入是主诊断命中条的 advice+summary（无需再次检索/触库），复用与 assessLocally 完全一致的
 * 「文本定档 → 险种严格度 / 严重度 / 保额修正」口径，保证和主结论同源、可解释。
 * 零命中（base=null）时各险种一律 manual，不臆造结论。
 */
export function compareProducts(primaryText: string, kase: IUwCase, diseaseName = ''): ProductComparison[] {
  // ICD 模板条目：直接用病种口径的五险种结论，避免「同一句话套四个险种」
  if (diseaseName) {
    const prof = diseaseProfile({ name: diseaseName, category: '', summary: '', advice: primaryText });
    if (prof.template) {
      const baseLevel = CONCLUSION_META[verdictForProduct(prof, kase.apply_product).tier].level;
      return COMPARE_PRODUCTS.map((product) => {
        const v = verdictForProduct(prof, product);
        return { product, conclusion: v.tier, delta: CONCLUSION_META[v.tier].level - baseLevel };
      });
    }
  }
  const base = conclusionFromAdvice(primaryText);
  if (!base) return COMPARE_PRODUCTS.map((product) => ({ product, conclusion: 'manual' as const, delta: 0 }));
  const severity = severityShift(kase.severity);
  const amount = amountShift(kase.apply_amount);
  return COMPARE_PRODUCTS.map((product) => {
    const strict = PRODUCT_STRICTNESS[product] ?? 0;
    return { product, conclusion: shiftConclusion(base, strict + severity + amount), delta: strict };
  });
}

// ── AI 增强：prompt 构造与输出解析 ───────────────────────────────────

export interface AiAssessmentOutput {
  conclusion: UwConclusion;
  confidence: UwConfidence;
  summary: string;
  reasons: string[];
}

const CONCLUSION_KEYS = Object.keys(CONCLUSION_META) as UwConclusion[];

export function buildAssessPrompt(kase: IUwCase, local: LocalAssessment): {
  system: string;
  user: string;
} {
  const evidenceText = local.evidence
    .slice(0, 5)
    .map((e, i) => `[${i + 1}] ${e.name}（${e.category}）摘要：${e.summary}；核保建议：${e.advice}`)
    .join('\n')
    || '（知识库无命中）';
  const system = [
    '你是一名资深人身险核保师，帮保险代理人做投保前预判。基于客户健康告知与病历摘要，',
    '结合内置核保知识库的证据，给出该客户投保意向险种的参考核保结论。',
    '只输出一个 JSON 对象，不要输出任何其他文字，格式：',
    '{"conclusion":"standard|preferred|rated|excluded|deferred|declined|manual","confidence":"高|中|低","summary":"一句话结论","reasons":["理由1","理由2"]}',
    'reasons 逐条按险种说明核保依据（标体/加费幅度建议/除外责任/延期观察时长），最多 6 条，每条不超过 60 字。',
    '结论仅供代理人沟通参考，最终以保险公司正式核保为准。',
  ].join('');
  const user = [
    `客户：${kase.applicant_name}（${kase.gender === 'male' ? '男' : kase.gender === 'female' ? '女' : '性别未填'}，${kase.age ?? '年龄未填'} 岁）`,
    `职业：${kase.occupation || '未填'}；吸烟：${kase.smoking || '未填'}；饮酒：${kase.drinking || '未填'}`,
    kase.height_cm && kase.weight_kg ? `身高体重：${kase.height_cm}cm / ${kase.weight_kg}kg` : '',
    `主诊断：${kase.disease_name}（${kase.disease_category || '未分类'}，严重程度：${kase.severity}）`,
    `确诊时间：${kase.diagnosed_at || '未填'}；病程：${kase.duration || '未填'}；治疗状态：${kase.treatment_status || '未填'}`,
    kase.complications ? `并发症 / 合并症：${kase.complications}` : '',
    kase.family_history ? `家族史：${kase.family_history}` : '',
    `投保意向：${kase.apply_product}，保额 ${kase.apply_amount >= 1_000_000 ? `${Math.round(kase.apply_amount / 100 / 10000)} 万元` : `${Math.round(kase.apply_amount / 100)} 元`}`,
    kase.notes ? `补充说明：${kase.notes}` : '',
    '',
    '核保知识库命中证据：',
    evidenceText,
    '',
    `本地规则初评：${CONCLUSION_META[local.conclusion].label}（置信度${local.confidence}）`,
    '请给出最终参考结论与理由。',
  ].filter(Boolean).join('\n');
  return { system, user };
}

/** 解析大模型输出：只认第一个 JSON 对象；字段非法 / 缺失返回 null（由调用方回退本地） */
export function parseAiAssessment(raw: string): AiAssessmentOutput | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    const conclusion = String(obj.conclusion ?? '') as UwConclusion;
    if (!CONCLUSION_KEYS.includes(conclusion)) return null;
    const confidence = String(obj.confidence ?? '中');
    const summary = String(obj.summary ?? '').slice(0, 200);
    const reasons = Array.isArray(obj.reasons)
      ? obj.reasons.map((r) => String(r).slice(0, 120)).filter(Boolean).slice(0, 6)
      : [];
    if (!summary) return null;
    return {
      conclusion,
      confidence: confidence === '高' || confidence === '中' || confidence === '低' ? confidence : '中',
      summary,
      reasons,
    };
  } catch {
    return null;
  }
}
