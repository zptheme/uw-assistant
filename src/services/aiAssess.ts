// 评估编排服务：触库层（S3 边界：domain 零 IO，落库都走这里）。
// 一条评估 = 一个事务：评估插入 + 案例状态翻转 + 日志，flush 立即落盘。
// EXPORTS: runAssessment
import { searchUwDiseases, logAction, repos } from '@/db/repositories';
import { nowIso } from '@/db/database';
import { unitOfWork } from '@/db/unitOfWork';
import type { IUwCase, IUwAssessment } from '@/data/types';
import { assessLocally, buildAssessPrompt, parseAiAssessment, splitKeywords, type AiAssessmentOutput, type LocalAssessment } from '@/domain/assessment';
import { applyEvidenceGuard, readEvidenceGap, type EvidenceGap } from '@/domain/evidenceGuard';
import { callChatCompletion, entryLabel, resolveEntry } from '@/domain/ai';
import { getAiConfig } from './aiConfig';

export interface AssessmentResult {
  assessment: IUwAssessment;
  local: LocalAssessment;
  ai: AiAssessmentOutput | null;
  aiError: string;
  /** 本次评估的依据缺口（结论是否被降级） */
  gap: EvidenceGap;
}

/**
 * 执行一次核保评估：
 * ① 本地检索（主诊断 + 并发症拆词） → ② 规则初评 →
 * ③ 有模型配置则 AI 增强（失败 / 解析失败自动回退本地） → ④ 事务落库
 * 永不抛错中断 UI：AI 失败只降级并带回 aiError。
 */
export async function runAssessment(kase: IUwCase, useAi: boolean, createdBy: string, modelId?: string | null): Promise<AssessmentResult> {
  // ① 本地检索：主诊断全名优先，并发症 / 家族史拆词作次要检索
  const primaryHits = searchUwDiseases(kase.disease_name, 5);
  const secondaryKws = [...splitKeywords(kase.complications), ...splitKeywords(kase.family_history)]
    .filter((k) => k !== kase.disease_name.trim());
  const secondaryHits: typeof primaryHits = [];
  const seen = new Set(primaryHits.map((d) => d.id));
  for (const kw of secondaryKws.slice(0, 4)) {
    for (const d of searchUwDiseases(kw, 3)) {
      if (!seen.has(d.id)) {
        seen.add(d.id);
        secondaryHits.push(d);
      }
    }
  }

  // ② 本地规则初评（纯函数）
  const local = assessLocally(kase, primaryHits, secondaryHits);

  // ③ 可选 AI 增强
  let ai: AiAssessmentOutput | null = null;
  let aiError = '';
  let aiUsed = 0;
  let modelName = '';
  const cfg = getAiConfig();
  const entry = useAi ? resolveEntry(cfg, modelId) : null;
  if (useAi && entry) {
    modelName = entryLabel(entry);
    try {
      const { system, user } = buildAssessPrompt(kase, local);
      const raw = await callChatCompletion(cfg, [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ], 0.2, entry.id);
      ai = parseAiAssessment(raw);
      if (!ai) aiError = 'AI 输出无法解析为约定格式，已回退本地评估';
      else aiUsed = 1;
    } catch (e) {
      aiError = `大模型调用失败：${String(e).slice(0, 160)}`;
    }
  } else if (useAi) {
    aiError = '未配置 AI 模型，仅本地规则评估';
  }

  // ④ 合成最终结论并落库（一个用户动作 = 一个事务）
  const finalConclusion = ai?.conclusion ?? local.conclusion;
  const finalConfidence = ai?.confidence ?? local.confidence;
  let finalSummary = ai?.summary ?? local.summary;
  const finalReasons = ai?.reasons?.length ? ai.reasons : local.reasons;
  if (aiError) finalReasons.push(`AI 提示：${aiError}`);

  // ⑤ 依据守卫：资料不够就不许出确定档位（AI 结论同样受约束）
  const gap = readEvidenceGap(kase, repos.docs.where('case_id', kase.id));
  const guarded = applyEvidenceGuard(finalConclusion, finalConfidence, gap);
  if (guarded.notes.length > 0) finalReasons.unshift(...guarded.notes);
  if (guarded.downgraded) {
    finalSummary = `「${kase.disease_name}」投保${kase.apply_product}：依据不足（${gap.reason}），本次仅给「建议人工」，补齐后重新评估`;
  }

  const assessment = unitOfWork<IUwAssessment>(() => {
    const row = repos.assessments.insert({
      case_id: kase.id,
      conclusion: guarded.conclusion,
      confidence: guarded.confidence,
      summary: finalSummary,
      reasons: JSON.stringify(finalReasons),
      evidence: JSON.stringify(local.evidence),
      local_hits: local.localHits,
      ai_used: aiUsed,
      model_name: aiUsed ? modelName : '',
      created_by: createdBy,
      missing_critical: gap.missingCritical,
      review_status: '',
      review_note: '',
      reviewed_by: '',
      reviewed_at: '',
    });
    if (kase.status === 'draft') {
      repos.cases.update(kase.id, { status: 'done' });
    }
    logAction('核保评估', `「${kase.applicant_name}」${kase.disease_name} · ${finalSummary}`);
    return row;
  }, { flush: true });
  return { assessment, local, ai: aiUsed ? ai : null, aiError, gap };
}

/** 评估时间轴用的分组辅助（按天分组倒序） */
export function groupAssessmentsByDate(rows: IUwAssessment[]): Map<string, IUwAssessment[]> {
  const out = new Map<string, IUwAssessment[]>();
  for (const a of [...rows].sort((x, y) => y.created_at.localeCompare(x.created_at))) {
    const day = (a.created_at || nowIso()).slice(0, 10);
    if (!out.has(day)) out.set(day, []);
    out.get(day)!.push(a);
  }
  return out;
}
