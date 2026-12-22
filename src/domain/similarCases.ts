// 相似历史案例参考：把「当前案例」与「已评估历史案例」做相似度排序（**纯领域层，零 IO**）。
// 检索（跨表 JOIN）由 services/db 层做，这里只按疾病 / 分类 / 险种 / 结论算分与解释，便于单测。
// EXPORTS: SimilarCaseInput, rankSimilarCases

import { CONCLUSION_META } from '@/data/types';
import type { UwConclusion } from '@/data/types';

export interface SimilarCaseInput {
  id: string;
  caseId: string;
  applicantName: string;
  diseaseName: string;
  diseaseCategory: string;
  applyProduct: string;
  conclusion: UwConclusion;
  summary: string;
  createdAt: string;
}

export interface RankedSimilarCase extends SimilarCaseInput {
  score: number;
  /** 人话解释「为什么相似」 */
  why: string;
}

/**
 * 相似度打分（权重从高到低）：
 *   疾病名完全一致 +50 / 名称互相包含 +30；医学分类相同 +12；险种相同 +10；结论相同 +8。
 * 分数只用于排序与展示「为什么相似」，不参与任何核保判定。
 */
export function rankSimilarCases(
  current: { diseaseName: string; diseaseCategory: string; applyProduct: string; conclusion: UwConclusion | null },
  candidates: SimilarCaseInput[],
  limit = 5,
): RankedSimilarCase[] {
  const curDisease = current.diseaseName.trim();
  const ranked: RankedSimilarCase[] = [];
  for (const c of candidates) {
    let score = 0;
    const why: string[] = [];
    if (curDisease && c.diseaseName === curDisease) {
      score += 50;
      why.push('同一疾病');
    } else if (curDisease && (c.diseaseName.includes(curDisease) || curDisease.includes(c.diseaseName))) {
      score += 30;
      why.push('疾病名称相近');
    }
    if (current.diseaseCategory && c.diseaseCategory === current.diseaseCategory) {
      score += 12;
      why.push('同类疾病');
    }
    if (current.applyProduct && c.applyProduct === current.applyProduct) {
      score += 10;
      why.push('同一险种');
    }
    if (current.conclusion && c.conclusion === current.conclusion) {
      score += 8;
      why.push(`同为${CONCLUSION_META[c.conclusion].label}`);
    }
    if (score === 0) continue;
    ranked.push({ ...c, score, why: why.join(' · ') });
  }
  return ranked.sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}
