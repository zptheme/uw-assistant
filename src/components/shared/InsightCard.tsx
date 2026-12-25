// 结论洞察卡：把「最新评估」的三个下游能力收在一张卡里——
//   ① 依据溯源：命中的知识库规则全文（id/name/category/keyword/summary/advice）
//   ② 客户话术：七档结论一键生成合规沟通文本（可复制 / 分享微信）
//   ③ 多险种对比：同一疾病在重疾/医疗/寿险/意外险下的参考档位
// 三个都只依赖 latest.evidence + kase，纯展示 + 现成链路，零表改动。
// 动效：折叠高度弹簧展开；三个分区用 SegmentedTabs 滑块切换 + 面板方向淡入；依据逐条折叠。
// EXPORTS: default InsightCard

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Copy, MessageSquareText, Scale, Sparkles } from 'lucide-react';
import type { IUwCase } from '@/data/types';
import { CONCLUSION_META, type UwConclusion } from '@/data/types';
import type { UwEvidence } from '@/domain/assessment';
import { compareProducts } from '@/domain/assessment';
import { buildClientScript } from '@/domain/clientScript';
import { uwDiseasesByIds } from '@/db/repositories';
import { Button } from '@/components/ui/button';
import { IcWechat } from '@/components/icons';
import { ConclusionBadge } from '@/components/shared/ConclusionBadge';
import { SegmentedTabs } from '@/components/motion';
import { SPRING_SOFT, EASE_OUT } from '@/components/motion/presets';
import { buildShareText } from '@/lib/share';
import { copyWithToast } from '@/lib/clipboard';
import { shareWithToast } from '@/lib/share';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';

interface InsightCardProps {
  kase: IUwCase;
  conclusion: UwConclusion;
  evidence: UwEvidence[];
}

type Tab = 'evidence' | 'script' | 'products';

export default function InsightCard({ kase, conclusion, evidence }: InsightCardProps) {
  const [open, setOpen] = useState(false);
  // 默认停在「客户话术」：代理人的下一个动作永远是跟客户怎么说，而不是先看知识库原文
  const [tab, setTab] = useState<Tab>('script');

  const script = buildClientScript(kase, conclusion);
  // 主诊断命中条（evidence[0] 即 assessLocally 里的 best）的 advice+summary 作为多险种对比基线
  const primaryText = evidence[0] ? `${evidence[0].advice} ${evidence[0].summary}` : '';
  const comparisons = compareProducts(primaryText, kase, evidence[0]?.name);
  const evidenceRows = evidence.length > 0
    ? uwDiseasesByIds(evidence.map((e) => e.id))
    : [];

  const tabs = [
    { value: 'script' as Tab, label: '客户话术', icon: <MessageSquareText /> },
    { value: 'evidence' as Tab, label: '依据溯源', icon: <Sparkles /> },
    { value: 'products' as Tab, label: '多险种对比', icon: <Scale /> },
  ];

  return (
    <section className="m-card overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left"
        onClick={() => { haptic(); setOpen((v) => !v); }}
      >
        <span className="tile-ico is-sm is-grad">
          <Sparkles className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block t-h3 text-ink">结论洞察</span>
          <span className="mt-0.5 block text-[12px] text-ink-faint">话术可直接发客户 · 依据可溯源 · 多险种可对比</span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.22, ease: EASE_OUT }} className="flex shrink-0 text-ink-faint">
          <ChevronDown className="size-4" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ ...SPRING_SOFT, opacity: { duration: 0.2, ease: EASE_OUT } }}
            className="overflow-hidden"
          >
            <div className="border-t border-border/70 px-4 pb-4 pt-3">
              <SegmentedTabs
                items={tabs.map(({ value, label, icon }) => ({ value, label, icon }))}
                value={tab}
                onChange={(v) => { haptic(); setTab(v as Tab); }}
                ariaLabel="结论洞察分区"
                className="mb-3"
              />

              <AnimatePresence mode="wait" initial={false}>
                {tab === 'evidence' && (
                  <motion.div
                    key="evidence"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="space-y-2"
                  >
                    {evidenceRows.length === 0 ? (
                      <p className="py-3 text-center text-[13px] text-ink-faint">本次评估没有可展开的知识库依据。</p>
                    ) : (
                      evidenceRows.map((e, i) => {
                        const hit = evidence.find((x) => x.id === e.id);
                        return <EvidenceRow key={e.id} index={i} name={e.name} category={e.category} keyword={hit?.keyword} summary={e.summary} advice={e.advice} />;
                      })
                    )}
                  </motion.div>
                )}

                {tab === 'script' && (
                  <motion.div
                    key="script"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="space-y-3"
                  >
                    <p className="whitespace-pre-wrap rounded-[14px] bg-muted p-3 text-[13px] leading-relaxed text-ink-soft">{script}</p>
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="outline" className="h-9 rounded-full" onClick={() => void copyWithToast(script, '话术已复制')}>
                        <Copy className="size-3.5" /> 复制
                      </Button>
                      <Button size="sm" className="h-9 rounded-full" onClick={() => void shareWithToast(
                        buildShareText('投保沟通参考', [['结论', CONCLUSION_META[conclusion].label], ['话术', script]], '以上为核保预判，正式结论以保险公司为准。'),
                        '客户沟通话术',
                      )}>
                        <IcWechat size={15} /> 分享微信
                      </Button>
                    </div>
                  </motion.div>
                )}

                {tab === 'products' && (
                  <motion.div
                    key="products"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="space-y-2"
                  >
                    <p className="text-[12px] leading-relaxed text-ink-faint">同一疾病在不同险种下的参考档位，与主结论同源；仅供沟通参考。</p>
                    <div className="grid grid-cols-2 gap-2">
                      {comparisons.map((c, i) => (
                        <motion.div
                          key={c.product}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.24, ease: EASE_OUT, delay: i * 0.05 }}
                          className="flex items-center justify-between gap-1 rounded-[14px] bg-muted px-3 py-2"
                        >
                          <span className="text-[13px] font-semibold text-ink">{c.product}</span>
                          <ConclusionBadge conclusion={c.conclusion} />
                        </motion.div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** 依据条目：点按展开/收起原文（高度弹簧过渡） */
function EvidenceRow({ index, name, category, keyword, summary, advice }: {
  index: number;
  name: string;
  category: string;
  keyword?: string;
  summary?: string;
  advice?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT, delay: Math.min(index * 0.05, 0.2) }}
      className="rounded-[14px] bg-muted"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => { haptic(); setOpen((v) => !v); }}
        className={cn('flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px]')}
      >
        <span className="min-w-0 flex-1 truncate font-semibold text-ink">{name}（{category}）</span>
        {keyword && <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[11px] text-primary">命中：{keyword}</span>}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2, ease: EASE_OUT }} className="flex shrink-0 text-ink-faint">
          <ChevronDown className="size-3.5" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="detail"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ ...SPRING_SOFT, opacity: { duration: 0.18, ease: EASE_OUT } }}
            className="overflow-hidden"
          >
            <div className="border-t border-border/60 px-3 pb-2.5 pt-2">
              {summary && <p className="text-[13px] leading-relaxed text-ink-soft">{summary}</p>}
              {advice && <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{advice}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}