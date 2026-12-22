// 使用指南 / 更新记录：AppBar + 四个分页（快速上手 / 功能地图 / 常见问题 / 更新记录）。
// 更新记录统一从 src/lib/releases.ts 读取（与 What's New、版本号同一数据源），不再在页面里另维护一份。
// EXPORTS: default(GuidePage)
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookOpen, ChevronDown, ClipboardList, FolderSearch, History, Keyboard,
  LifeBuoy, LockKeyhole, ShieldCheck, Sparkles,
} from 'lucide-react';
import { AppBar, BrandMark } from '@/components/app';
import { Disclaimer } from '@/components/shared';
import { BlurHighlight, MorphicCardModal, SegmentedTabs } from '@/components/motion';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { APP_VERSION } from '@/lib/brand';
import { RELEASES } from '@/lib/releases';
import { EASE_OUT } from '@/lib/motion';
import { haptic } from '@/lib/haptics';
import { IcChevronRight } from '@/components/icons';

const QUICK_START = [
  { step: 1, title: '配置 AI 模型（可选）', desc: '设置里填入 OpenAI 兼容的服务商地址与密钥。不配也能用——知识库检索照常出结论。' },
  { step: 2, title: '新建核保案例', desc: '「核保案例 → 新建」，填写投保人、疾病名称、严重程度、并发症与投保信息。' },
  { step: 3, title: '补充病史资料', desc: '在案例详情里添加诊断、检查报告摘要、就诊医院与日期，作为评估依据留档。' },
  { step: 4, title: '发起核保评估', desc: '点「发起核保评估」：先检索核保知识库给出参考结论，配置了模型则再给出多维分析。' },
  { step: 5, title: '查看结论与导出', desc: '七档结论（优选 / 标体 / 加费 / 除外 / 延期 / 拒保 / 人工）带理由与依据，可复制分享或导出留档。' },
  { step: 6, title: '按疾病查知识库', desc: '「核保知识库」输入疾病名，返回该疾病的摘要与核保建议，可一键分享到微信。' },
];

const FEATURES = [
  {
    icon: FolderSearch,
    title: '疾病信息录入',
    desc: '结构化记录投保人、疾病、严重程度、并发症与投保信息，一个案例对应一次核保诉求。',
    to: '/cases',
  },
  {
    icon: ClipboardList,
    title: '病史资料管理',
    desc: '诊断、检查摘要、就诊医院与日期逐条留档，评估时作为依据引用。',
    to: '/cases',
  },
  {
    icon: Sparkles,
    title: 'AI 辅助评估',
    desc: '核保库检索 + 可选大模型多维分析；未配模型时按库内口径给出参考结论。',
    to: '/cases',
  },
  {
    icon: ShieldCheck,
    title: '核保结论展示',
    desc: '七档结论、置信度、理由与依据清晰呈现，明确免责边界。',
    to: '/history',
  },
  {
    icon: History,
    title: '结果记录与查询',
    desc: '每次评估自动留痕，可按结论 / 疾病 / 时间筛选，支持 CSV 导出（可脱敏）。',
    to: '/history',
  },
  {
    icon: BookOpen,
    title: '核保知识库',
    desc: '内置疾病核保参考库，按疾病名检索，作为评估依据。',
    to: '/knowledge',
  },
];

const ROLES = [
  { role: '管理员', desc: '全部功能：设置、密码与角色、备份恢复、清空数据。', tone: 'default' as const },
  { role: '核保员', desc: '录入案例、管理病史、发起评估、归档删除、导出记录。', tone: 'secondary' as const },
  { role: '只读', desc: '仅查看案例、结论与知识库，不能修改或导出。', tone: 'outline' as const },
];

const FAQ = [
  { q: '不配置 AI 模型能用吗？', a: '能。系统会检索核保知识库给出结构化参考结论，AI 只是增强分析与解释，并非必需。' },
  { q: '评估结论就是保险公司的核保结果吗？', a: '不是。本工具给出的是展业参考，正式核保结论以保险公司出具的书面文件为准。' },
  { q: '忘了角色切换密码怎么办？', a: '应用打开无需密码。密码仅用于切换角色（可选设置）；若遗忘，可在「设置 → 进入密码」用原密码修改，或清空数据后重新设置。' },
  { q: '如何切换到只读或核保员模式？', a: '管理员在「设置 → 角色切换」中选择，设了密码则需验证；切换后导航入口按角色收紧。' },
];

const TABS = [
  { value: 'quick', label: '快速上手' },
  { value: 'features', label: '功能地图' },
  { value: 'faq', label: '常见问题' },
  { value: 'changelog', label: '更新记录' },
];

function Panel({ children }: { children: ReactNode }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT }}
      className="m-card p-4"
    >
      {children}
    </motion.section>
  );
}

export default function GuidePage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('quick');
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div className="page-fill page-pad">
      <AppBar title="使用指南" />

      <Tabs value={tab} onValueChange={setTab} className="mt-2">
        <SegmentedTabs ariaLabel="指南分类" items={TABS} value={tab} onChange={setTab} />

        <TabsContent value="quick" className="mt-3">
          <Panel>
            <h2 className="t-h3 mb-3 text-ink">六步走完一次核保评估</h2>
            <p className="mb-3 text-[0.8125rem] leading-relaxed text-ink-soft">
              <BlurHighlight text="三步录入一个案例，补齐关键资料后发起评估；结论按病种口径逐条给出，并保留人工复核记录。" />
            </p>
            <div className="space-y-2.5">
              {QUICK_START.map((s) => (
                <div key={s.step} className="flex gap-2.5">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[12px] font-bold text-primary">{s.step}</span>
                  <div className="min-w-0">
                    <p className="text-[0.8125rem] font-semibold text-ink">{s.title}</p>
                    <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-soft">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="features" className="mt-3">
          <Panel>
            <h2 className="t-h3 mb-3 text-ink">功能模块</h2>
            <div className="space-y-2">
              {FEATURES.map((f) => (
                <button
                  key={f.title}
                  type="button"
                  onClick={() => { haptic(); navigate(f.to); }}
                  className="flex w-full items-center gap-3 rounded-[18px] border border-border bg-card px-3 py-2.5 text-left shadow-[0_2px_10px_hsl(240_40%_40%/0.04)] transition-transform active:scale-[0.985]"
                >
                  <span className="tile-ico is-sm">
                    <f.icon className="size-[17px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-ink">{f.title}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-soft">{f.desc}</span>
                  </span>
                  <IcChevronRight size={16} className="shrink-0 text-ink-faint" />
                </button>
              ))}
            </div>
            <p className="mb-2 mt-4 flex items-center gap-1.5 text-[0.8125rem] font-semibold text-ink"><LockKeyhole className="size-4 text-primary" /> 角色权限</p>
            <div className="space-y-2">
              {ROLES.map((r) => (
                <div key={r.role} className="rounded-xl border border-card-border bg-background p-3">
                  <Badge variant={r.tone}>{r.role}</Badge>
                  <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink-soft">{r.desc}</p>
                </div>
              ))}
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="faq" className="mt-3">
          <Panel>
            <h2 className="t-h3 mb-3 flex items-center gap-1.5 text-ink"><LifeBuoy className="size-4 text-primary" /> 常见问题</h2>
            <p className="mb-3 text-[0.75rem] leading-relaxed text-ink-faint">点问题展开完整回答。</p>
            <div className="space-y-2">
              {FAQ.map((f, i) => (
                <MorphicCardModal
                  key={f.q}
                  layoutId={`guide-faq-${i}`}
                  open={openFaq === i}
                  onOpenChange={(v) => setOpenFaq(v ? i : null)}
                  ariaLabel={f.q}
                  cardClassName="rounded-xl"
                  card={(
                    <div className="flex items-start gap-2 rounded-xl border border-card-border bg-background p-3">
                      <Keyboard className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 text-[0.8125rem] font-semibold text-ink">{f.q}</span>
                      <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-ink-faint" />
                    </div>
                  )}
                >
                  {() => (
                    <div>
                      <p className="flex items-start gap-2 pr-6 text-[0.9375rem] font-semibold leading-relaxed text-ink">
                        <Keyboard className="mt-1 size-4 shrink-0 text-primary" />
                        {f.q}
                      </p>
                      <p className="mt-3 text-[0.8125rem] leading-relaxed text-ink-soft">{f.a}</p>
                    </div>
                  )}
                </MorphicCardModal>
              ))}
            </div>
          </Panel>
        </TabsContent>

        <TabsContent value="changelog" className="mt-3">
          <Panel>
            <h2 className="t-h3 mb-3 text-ink">更新记录</h2>
            <div className="space-y-4">
              {RELEASES.map((c, idx) => (
                <motion.div
                  key={c.version}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: EASE_OUT, delay: Math.min(idx, 6) * 0.03 }}
                >
                  <div className="flex items-baseline gap-2">
                    <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[12px] font-bold text-primary">
                      v{c.version}
                    </span>
                    <span className="text-[0.75rem] text-ink-faint">{c.date}</span>
                    {idx === 0 && (
                      <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">当前版本</span>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {c.items.map((it) => (
                      <li key={it} className="flex items-start gap-2 text-[0.8125rem] leading-relaxed text-ink-soft">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                        {it}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              ))}
            </div>
          </Panel>
        </TabsContent>
      </Tabs>

      <button
        type="button"
        onClick={() => { haptic(); navigate('/official'); }}
        className="m-card mt-3 flex w-full items-center gap-3 px-3.5 py-3 text-left transition-transform active:scale-[0.99]"
      >
        <BrandMark size={40} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold text-ink">官方网站</span>
          <span className="mt-0.5 block text-[11.5px] text-ink-faint">zptheme.com · 子佩工作室</span>
        </span>
        <IcChevronRight size={18} className="shrink-0 text-ink-faint" />
      </button>

      <div className="mt-3">
        <Disclaimer />
      </div>
      <p className="mt-3 pb-2 text-center text-[0.75rem] text-ink-faint">保鉴 · 智能核保 v{APP_VERSION}</p>
    </div>
  );
}