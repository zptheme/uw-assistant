// 客户沟通话术：把七档核保结论转成可直接发给客户的合规文本（**纯领域层，零 IO**）。
//
// 合规口径（与公众号运营铁律一致）：
//   - 只讲「基于所提供健康信息的核保预判」，不承诺承保、不替保险公司下结论；
//   - 不推荐任何具体产品、不评价同业公司；
//   - 每份话术强制附带免责尾部，且可由调用方再追加。
// EXPORTS: buildClientScript, CONCLUSION_SCRIPT

import type { IUwCase, UwConclusion } from '@/data/types';
import { CONCLUSION_META } from '@/data/types';

interface ScriptTone {
  /** 给客户看的主句（不含免责） */
  lead: (disease: string, product: string) => string;
  /** 中性引导（不推荐产品、不评同业） */
  next: string;
}

const CONCLUSION_SCRIPT: Record<UwConclusion, ScriptTone> = {
  preferred: {
    lead: (d, p) => `根据您目前告知的「${d}」相关健康信息，投保${p}的初步预判比较乐观，有机会按较优条件承保。`,
    next: '建议如实、完整填写健康告知，最终条件以保险公司核保结果为准。',
  },
  standard: {
    lead: (d, p) => `根据您目前告知的「${d}」相关健康信息，投保${p}的初步预判是按标准条件承保。`,
    next: '请按实际情况完整告知，具体是否承保及承保条件以保险公司审核为准。',
  },
  rated: {
    lead: (d, p) => `根据您目前告知的「${d}」相关健康信息，投保${p}的初步预判可能需要加费承保。`,
    next: '加费幅度需由保险公司结合完整资料核定，建议先补充近期复查资料再提交。',
  },
  excluded: {
    lead: (d, p) => `根据您目前告知的「${d}」相关健康信息，投保${p}的初步预判可能存在责任除外。`,
    next: '除外范围以保险公司在合同中的约定为准，投保前请仔细核对条款。',
  },
  deferred: {
    lead: (d, p) => `根据您目前告知的「${d}」相关健康信息，投保${p}的初步预判可能需要延期观察。`,
    next: '建议按医嘱治疗并保留复查记录，待情况稳定后再提交正式投保申请。',
  },
  declined: {
    lead: (d, p) => `根据您目前告知的「${d}」相关健康信息，投保${p}的初步预判承保可能性较低。`,
    next: '这只是投保前的预判，不代表保险公司最终结论；如有异议可通过正式核保或人工复核确认。',
  },
  manual: {
    lead: (d, p) => `关于您告知的「${d}」投保${p}，现有信息还不足以做出可靠的初步判断。`,
    next: '建议补充完整病历与近期复查资料，由专业人员结合保险公司规则进一步评估。',
  },
};

const DISCLAIMER = [
  '',
  '温馨提示：以上内容是基于您已告知信息做出的核保预判，仅供参考，',
  '不代表任何保险公司的正式核保结论。是否承保、承保条件及除外范围均以保险公司',
  '审核并出具的正式文件为准。请勿据此做出投保决策或停止其他保障安排。',
].join('\n');

/**
 * 生成给客户看的沟通话术（纯函数，输入只有案例与结论档位）。
 * 向用户说明时一律用「初步预判」，且不出现具体公司/产品名。
 */
export function buildClientScript(kase: IUwCase, conclusion: UwConclusion): string {
  const tone = CONCLUSION_SCRIPT[conclusion];
  const disease = kase.disease_name.trim() || '相关健康状况';
  const product = kase.apply_product || '意向险种';
  const lines = [
    `【投保沟通参考】${CONCLUSION_META[conclusion].label}`,
    '',
    tone.lead(disease, product),
    tone.next,
    DISCLAIMER,
  ];
  return lines.join('\n');
}
