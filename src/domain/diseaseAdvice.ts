// 把病种口径渲染成「可落库的核保建议」文本。
//
// 用途：知识库 1.4 万条 ICD 条目原先的 advice 是批量生成的同一套模板句
// （「XX 的关键在于…寿险、重疾险：治愈后多数标体」），存进库的就是那段话，
// 案例证据卡、分享、导出都会原样带出去，专业上站不住。这里按病种口径
// 重新组织成可读的段落，由迁移写回 uw_diseases，让「数据本身」就是专业口径。
//
// 写法约束：只陈述核保判断看什么、各险种通常怎么判、需要哪些资料，
// 用「通常 / 多数 / 可争取 / 需个案」这类可被资料推翻的措辞，不下绝对结论。
//
// EXPORTS: ADVICE_PREFIX, renderAdvice, renderSummary

import { CONCLUSION_META } from '@/data/types';
import type { DiseaseProfile } from './diseaseProfile';

/** 生成文本的统一开头，迁移与识别都靠它 */
export const ADVICE_PREFIX = '核保关注：';

const trimDot = (s: string) => s.replace(/[。；;]+$/, '');

/**
 * 意见文本本身是独立句（“医疗险除外甲状腺疾病”），拼进“医疗险：责任除外”后
 * 会重复险种名和费率，这里去掉开头险种名、纯费率句、句中重复的“，寿险 +25%”。
 */
function cleanReason(reason: string, product: string): string {
  let s = trimDot(reason).trim();
  s = s.replace(new RegExp(`^${product}\\s*`), '').replace(/^[，,、：:]\s*/, '');
  const bareRate = s.replace(/[+＋]?\s*[\d.]+\s*%\s*(~\s*[+＋]?\s*[\d.]+\s*%)?/, '').trim();
  if (bareRate === '' && /[%％]/.test(s)) return '';
  if (/^(可)?标体(承保)?$/.test(s)) return '';
  s = s.replace(
    new RegExp(`，\\s*${product}\\s*[+＋]?\\s*[\\d.]+\\s*%\\s*(~\\s*[+＋]?\\s*[\\d.]+\\s*%)?`),
    '',
  );
  return s;
}

/** 建议正文：关注点 → 五险种逐条 → 资料 → 复核条件 */
export function renderAdvice(p: DiseaseProfile): string {
  const lines: string[] = [];
  lines.push(`${ADVICE_PREFIX}${p.focus.slice(0, 4).join('；')}。`);
  for (const v of p.verdicts) {
    const head = v.rate
      ? `${CONCLUSION_META[v.tier].label}（${v.rate}）`
      : CONCLUSION_META[v.tier].label;
    const reason = cleanReason(v.reason, v.product);
    lines.push(reason ? `${v.product}：${head}。${reason}。` : `${v.product}：${head}。`);
  }
  lines.push(`需提供：${p.docs.join('、')}。`);
  if (p.review) lines.push(`复核条件：${trimDot(p.review)}。`);
  return lines.join('\n');
}

/** 摘要：一句话说清核保看什么，不重复病名 */
export function renderSummary(p: DiseaseProfile): string {
  const [a, b] = p.focus;
  const key = b ? `${a}、${b}` : a;
  return `核保判断主要看${key}；资料不全或要素缺失时，按延期或转人工处理。`;
}
