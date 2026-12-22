// 相似历史案例参考：展示 domain/similarCases 排好序的历史评估，点击跳对应案例（纯展示）。
// EXPORTS: default SimilarCasesCard

import { motion } from 'framer-motion';
import { ArrowUpRight, BookMarked } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { RankedSimilarCase } from '@/domain/similarCases';
import { ConclusionBadge } from '@/components/shared/ConclusionBadge';
import { EmptyHint } from '@/components/shared/EmptyHint';
import { fmtDateTime } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { EASE_OUT } from '@/lib/motion';

export default function SimilarCasesCard({ rows }: { rows: RankedSimilarCase[] }) {
  const navigate = useNavigate();
  return (
    <section className="m-card p-5">
      <div className="mb-2 flex items-center gap-2">
        <BookMarked className="size-4 text-primary" />
        <h2 className="t-h3 text-ink">相似历史案例</h2>
        <span className="ml-auto text-[0.75rem] text-ink-faint">按相似度排序</span>
      </div>
      {rows.length === 0 ? (
        <EmptyHint dense>暂无可参考的历史评估案例。</EmptyHint>
      ) : (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <motion.button
              key={r.id}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT, delay: Math.min(i * 0.05, 0.2) }}
              whileTap={{ scale: 0.99 }}
              onClick={() => { haptic(); navigate(`/cases/${r.caseId}`); }}
              className="w-full rounded-[16px] bg-muted px-3.5 py-2.5 text-left transition-colors hover:bg-primary-soft"
            >
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                  {r.applicantName} · {r.diseaseName}
                </span>
                <ConclusionBadge conclusion={r.conclusion} />
                <ArrowUpRight className="size-3.5 shrink-0 text-ink-faint" />
              </div>
              <p className="mt-1 text-[0.75rem] text-primary">{r.why}</p>
              <p className="mt-1 line-clamp-1 text-[0.75rem] text-ink-faint">{r.summary} · {fmtDateTime(r.createdAt)}</p>
            </motion.button>
          ))}
        </div>
      )}
    </section>
  );
}