// 依据充分性守卫 + 结论三层文案（**纯领域层，零 IO**）。
//
// 为什么需要它：本地知识库只回答了「这个疾病通常怎么核保」，而没说「这位客户的资料够不够支撑这个结论」。
// 于是出现过「0 份病史资料 + 甲状腺结节 → 直接给她一个拒保结论」的险情——
// 代理人拿这句话去跟客户沟通，比不评估更糟。
//
// 规则（只看告知清单，不猜医学）：
//   ① 没有任何病史资料 → 无从核实程度，结论降级为「建议人工」；
//   ② 缺检查报告（分级 / 指标的唯一书面依据）→ 同样降级；
//   ③ 其他关键项缺 ≥ 2 项 → 降级；
//   ④ 只缺 1 项非致命关键项 → 保留档位，但置信度不得为「高」。
// 降级不等于否定：档位改为 manual，理由里写清缺什么、补什么，补完可重新评估。
// EXPORTS: EvidenceGap, readEvidenceGap, applyEvidenceGuard, conclusionLayers, NEXT_STEP
import type { IUwCase, IUwCaseDoc, UwConfidence, UwConclusion } from '@/data/types';
import { buildDisclosureChecklist, type DisclosureItem } from './disclosure';

export interface EvidenceGap {
  /** 全量清单（含已填项，供勾选导出用） */
  items: DisclosureItem[];
  /** 未补全项数 */
  missing: number;
  /** 未补全项里的关键项数 */
  missingCritical: number;
  /** 关键项标签，直接拼文案 */
  criticalLabels: string[];
  docCount: number;
  /** 是否缺检查报告（最要命的一项） */
  missingExam: boolean;
  /** 依据是否不足以给出确定档位 */
  insufficient: boolean;
  /** 不足的一句话原因 */
  reason: string;
}

export function readEvidenceGap(kase: IUwCase, docs: IUwCaseDoc[]): EvidenceGap {
  const items = buildDisclosureChecklist(kase, docs);
  const missingItems = items.filter((i) => !i.filled);
  const criticalItems = missingItems.filter((i) => i.critical);
  const missingExam = missingItems.some((i) => i.key === 'exam_report');
  const docCount = docs.filter((d) => !d.deleted_at).length;

  let insufficient = false;
  let reason = '';
  if (docCount === 0) {
    insufficient = true;
    reason = '尚无任何病史资料，无法核实疾病程度';
  } else if (missingExam) {
    insufficient = true;
    reason = '缺少检查报告，无法确认分级 / 关键指标';
  } else if (criticalItems.length >= 2) {
    insufficient = true;
    reason = `${criticalItems.length} 项关键告知未补全`;
  }

  return {
    items,
    missing: missingItems.length,
    missingCritical: criticalItems.length,
    criticalLabels: criticalItems.map((i) => i.label),
    docCount,
    missingExam,
    insufficient,
    reason,
  };
}

export interface GuardedConclusion {
  conclusion: UwConclusion;
  confidence: UwConfidence;
  /** 追加到理由列表里的说明（不含空串） */
  notes: string[];
  /** 是否发生了降级（UI 用来标「依据不足」角标） */
  downgraded: boolean;
}

/**
 * 把依据缺口叠加到结论上：不足则强制 manual，够了只把置信度压到「中」。
 * AI 结论同样要过这一关 —— 大模型再自信，也不该替客户把没给的资料“脑补”出来。
 */
export function applyEvidenceGuard(
  conclusion: UwConclusion,
  confidence: UwConfidence,
  gap: EvidenceGap,
): GuardedConclusion {
  if (gap.insufficient) {
    return {
      conclusion: 'manual',
      confidence: '低',
      downgraded: conclusion !== 'manual',
      notes: [
        `依据不足：${gap.reason}，结论降级为「建议人工」`,
        gap.criticalLabels.length > 0
          ? `补齐后再评估会更准：${gap.criticalLabels.slice(0, 4).join('、')}`
          : '补齐病史资料后再评估会更准',
      ],
    };
  }
  if (gap.missingCritical > 0 && confidence === '高') {
    return {
      conclusion,
      confidence: '中',
      downgraded: false,
      notes: ['部分告知项未补全，置信度已下调为「中」'],
    };
  }
  return { conclusion, confidence, notes: [], downgraded: false };
}

/** 七档结论的「下一步动作」：给代理人看的一句话操作建议（与客户话术分开） */
export const NEXT_STEP: Record<UwConclusion, string> = {
  preferred: '按实际健康情况如实告知，可直接提交投保申请。',
  standard: '整理好病历摘要后提交，告知项逐条如实填写。',
  rated: '补一份近 3 个月复查资料，再提交争取更低的加费幅度。',
  excluded: '与客户确认是否接受除外责任，必要时对比同类险种条款。',
  deferred: '约定复查日期（已可设复查提醒），资料齐了再重新评估。',
  declined: '换险种或换公司试算（多险种对比），并告知客户这是预判不是最终结论。',
  manual: '补齐关键告知与检查报告后再评估；也可以直接转人工核保。',
};

export interface ConclusionLayers {
  /** 档位名（参考结论） */
  label: string;
  /** 给客户听得懂的一句话（不承诺承保） */
  plain: string;
  /** 代理人下一步做什么 */
  nextStep: string;
}

const PLAIN: Record<UwConclusion, string> = {
  preferred: '有机会按较优条件承保',
  standard: '有机会按标准条件承保',
  rated: '可能需要加费承保',
  excluded: '可能需要对相关责任做除外',
  deferred: '通常需要先观察一段时间再投保',
  declined: '按目前信息承保可能性较低',
  manual: '信息还不够，需要先补资料或转人工核保',
};

/** 结论三层：参考结论 → 客户可听的说法 → 下一步动作 */
export function conclusionLayers(c: UwConclusion, label: string): ConclusionLayers {
  return { label, plain: PLAIN[c], nextStep: NEXT_STEP[c] };
}
