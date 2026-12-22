// 官方网站（保鉴 2.0）：品牌卡 + 打开官网 / 复制网址。
// 桌面 Tauri 用应用内独立窗口（zptheme.com 防内嵌，iframe 会白屏）；
// 移动端（Android / 浏览器）直接用系统浏览器打开，失败自动复制网址兜底。
// EXPORTS: default OfficialSitePage
import { useCallback, useState } from 'react';
import { Copy, Globe, Loader2, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { AppBar, BrandMark } from '@/components/app';
import { OFFICIAL_SITE } from '@/lib/brand';
import { openExternal } from '@/lib/openExternal';
import { copyWithToast } from '@/lib/clipboard';
import { isTauri } from '@/lib/platform';
import { haptic } from '@/lib/haptics';
import { EASE_OUT } from '@/lib/motion';

const IS_MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export default function OfficialSitePage() {
  const [opening, setOpening] = useState(false);

  const openInBrowser = useCallback(async () => {
    haptic();
    try {
      await openExternal(OFFICIAL_SITE);
    } catch {
      await copyWithToast(OFFICIAL_SITE, '网址已复制，请粘贴到浏览器打开');
    }
  }, []);

  const openSite = useCallback(async () => {
    haptic();
    if (!isTauri() || IS_MOBILE) {
      setOpening(true);
      try {
        await openInBrowser();
      } finally {
        setOpening(false);
      }
      return;
    }
    setOpening(true);
    try {
      const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const label = 'official-site';
      const existing = await WebviewWindow.getByLabel(label);
      if (existing) {
        await existing.setFocus();
        toast.success('已切换到官网窗口');
        return;
      }
      const win = new WebviewWindow(label, {
        url: OFFICIAL_SITE,
        title: '官方网站',
        width: 1024,
        height: 768,
        center: true,
        resizable: true,
      });
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, 2000); // Android 上事件可能不回传，超时仍视为已发起
        void win.once('tauri://created', () => { window.clearTimeout(timer); resolve(); });
        void win.once('tauri://error', (e) => { window.clearTimeout(timer); reject(new Error(String(e))); });
      });
      toast.success('官网已在应用内窗口打开');
    } catch (e) {
      console.warn('[official] 应用内窗口失败，降级系统浏览器：', e);
      await openInBrowser();
    } finally {
      setOpening(false);
    }
  }, [openInBrowser]);

  return (
    <div className="page-fill page-pad">
      <AppBar title="官方网站" />

      <div className="space-y-3 pt-3">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE_OUT }}
          className="m-card relative overflow-hidden px-5 pb-6 pt-7 text-center"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-32"
            style={{ background: 'radial-gradient(70% 100% at 50% 0%, hsl(from var(--primary) h s l / 0.12), transparent 72%)' }}
          />
          <div className="relative flex justify-center">
            <BrandMark size={68} glow />
          </div>
          <h2 className="relative mt-4 text-[22px] font-extrabold tracking-tight text-ink">zptheme.com</h2>
          <p className="relative mt-1.5 text-[12.5px] text-ink-soft">子佩工作室 · 产品展示与技术动态</p>

          <div className="relative mt-4 flex flex-wrap justify-center gap-1.5">
            {['保鉴', '作品矩阵', '技术动态'].map((t) => (
              <span key={t} className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary">
                {t}
              </span>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void openSite()}
            disabled={opening}
            className="cta-grad relative mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-bold disabled:opacity-70"
          >
            {opening ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
            打开官网
          </button>
          <button
            type="button"
            onClick={() => void copyWithToast(OFFICIAL_SITE, '网址已复制')}
            className="relative mt-2.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-background text-[13.5px] font-semibold text-ink active:scale-[0.99]"
          >
            <Copy className="size-3.5" /> 复制网址
          </button>
        </motion.section>

        <div className="flex items-start gap-2 rounded-2xl bg-primary-soft px-3.5 py-3 text-[11.5px] leading-relaxed text-primary">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          <span>官网由子佩工作室维护，内容版权归 zptheme.com 所有；手机上会使用系统浏览器打开。</span>
        </div>
      </div>
    </div>
  );
}