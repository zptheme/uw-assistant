// 健康告知补全清单：按疾病关键词 / 医学分类给出「一份合格带病投保告知应该补哪些项」，
// 再与案例已填字段、已录病史资料对照，算出仍缺的关键项（**纯领域层，零 IO**）。
//
// 规则是纯声明数据（src/data/disclosureRules.ts），这里只做匹配与差集：
//   - domain 不 import '@/db'，判定完全靠传入的 kase + docs；
//   - 缺项按 critical 优先排序，UI 只展示未补全项。
// EXPORTS: DisclosureItem, buildDisclosureChecklist, countMissingDisclosure

import type { IUwCase, IUwCaseDoc } from '@/data/types';
import {
  DISCLOSURE_RULES,
  UNIVERSAL_RULES,
  type DisclosureRule,
} from '@/data/disclosureRules';

export interface DisclosureItem {
  key: string;
  label: string;
  hint: string;
  /** 缺该项是否会明显影响结论可靠性 */
  critical: boolean;
  filled: boolean;
}

/** 判断一段自由文本是否出现规则里的任一关键词 */
function hasAny(text: string, keys: string[]): boolean {
  if (!text) return false;
  return keys.some((k) => text.includes(k));
}

/** 通用项：直接看案例字段 / 病史资料类型是否已填 */
function universalFilled(rule: DisclosureRule, kase: IUwCase, docs: IUwCaseDoc[]): boolean {
  switch (rule.key) {
    case 'diagnosed_at': return Boolean(kase.diagnosed_at.trim());
    case 'duration': return Boolean(kase.duration.trim());
    case 'treatment_status': return Boolean(kase.treatment_status);
    case 'exam_report': return docs.some((d) => d.kind === '检查报告' && (d.summary.trim() || d.diagnosis.trim()));
    case 'complications': return Boolean(kase.complications.trim());
    case 'family_history': return Boolean(kase.family_history.trim());
    default: return false;
  }
}

/**
 * 生成补全清单。
 * - 命中疾病专属规则 → 在通用项之上追加该病种的「必补关键项」；
 * - 专属项的 filled 判据：案例补充说明或任一病史摘要里出现关键词（如分级 / 大小 / 复查日期）。
 */
export function buildDisclosureChecklist(kase: IUwCase, docs: IUwCaseDoc[]): DisclosureItem[] {
  const allText = [kase.notes, kase.complications, ...docs.map((d) => `${d.diagnosis} ${d.summary}`)]
    .filter(Boolean).join(' ');

  const matched = DISCLOSURE_RULES.filter((r) =>
    hasAny(kase.disease_name, r.match) || hasAny(kase.disease_category, r.match),
  );

  const rules: DisclosureRule[] = [...UNIVERSAL_RULES, ...matched.flatMap((r) => r.items)];
  // 同 key 去重（通用项与专属项可能撞名，以先出现的通用项为准）
  const seen = new Set<string>();
  const unique = rules.filter((r) => (seen.has(r.key) ? false : (seen.add(r.key), true)));

  return unique.map((r) => ({
    key: r.key,
    label: r.label,
    hint: r.hint,
    critical: r.critical,
    filled: r.scope === 'universal'
      ? universalFilled(r, kase, docs)
      : hasAny(allText, r.check),
  }));
}

/** 未补全项数量（供列表 / 看板做「待补全 N 项」提示） */
export function countMissingDisclosure(items: DisclosureItem[]): number {
  return items.filter((i) => !i.filled).length;
}
