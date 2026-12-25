// 结论竖版图卡：1080 × 1440 竖图，直接 Canvas 绘制（不依赖 html2canvas、不等 DOM）。
//
// 为什么自己画：html2canvas 抓的是页面排版，抓出来必然带页面壳（返回按钮、底部导航），
// 而且中文字体在 WebView 里偶发错位。图卡只需要 6 段固定内容，自己画更稳、更快。
// 内容一律走「客户能听懂的结论 + 下一步」，不写内部置信度术语；姓名按全局脱敏设置打码。
// EXPORTS: PosterInput, renderConclusionPoster, shareOrSavePoster, posterFileName
import { CONCLUSION_META, type UwConclusion } from '@/data/types';
import { APP_VERSION, BRAND_NAME, BRAND_TAGLINE } from './brand';
import { isAndroid, isTauri, tauriInvoke } from './platform';

export interface PosterInput {
  name: string;
  disease: string;
  product: string;
  amountText: string;
  conclusion: UwConclusion;
  /** 客户听得懂的一句话 */
  plain: string;
  /** 代理人下一步动作 */
  nextStep: string;
  summary: string;
}

const W = 1080;
const H = 1440;

const TONE: Record<UwConclusion, { accent: string; soft: string }> = {
  preferred: { accent: '#0E9F6E', soft: '#E8F7F1' },
  standard: { accent: '#1271D6', soft: '#E9F1FC' },
  rated: { accent: '#C2740A', soft: '#FDF3E2' },
  excluded: { accent: '#B45309', soft: '#FDF0E6' },
  deferred: { accent: '#7C5CD6', soft: '#F2EEFC' },
  declined: { accent: '#C53030', soft: '#FCECEC' },
  manual: { accent: '#5A6B7C', soft: '#EFF2F5' },
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 按像素宽度断行（中文按字断，英文按空格断） */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 6): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    const probe = line + ch;
    if (ctx.measureText(probe).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else {
      line = probe;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (Array.from(text).length > lines.join('').length) {
      lines[maxLines - 1] = `${last.slice(0, Math.max(last.length - 1, 0))}…`;
    }
  }
  return lines;
}

export async function renderConclusionPoster(i: PosterInput): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布不可用');

  const tone = TONE[i.conclusion];
  const meta = CONCLUSION_META[i.conclusion];

  // 背景：深墨蓝 → 青，收敛后不再用亮蓝紫
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
  bg.addColorStop(0, '#0A1A2A');
  bg.addColorStop(0.55, '#10283A');
  bg.addColorStop(1, '#0C3038');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 顶部品牌
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '600 30px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText(`${BRAND_NAME} · ${BRAND_TAGLINE}`, 80, 110);
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.font = '400 24px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText('购前核保预判 · 不替代保险公司正式结论', 80, 150);

  // 客户与疾病
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 60px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText(i.name, 80, 250);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '400 34px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText(`${i.disease} · ${i.product} · ${i.amountText}`, 80, 306);
  if (ctx.measureText(`${i.disease} · ${i.product} · ${i.amountText}`).width > W - 160) {
    ctx.clearRect(80, 270, W - 160, 50);
    ctx.fillText(wrap(ctx, `${i.disease} · ${i.product} · ${i.amountText}`, W - 160, 1)[0], 80, 306);
  }

  // 建议卡（结论 + 客户能听懂的一句话）
  const cardY = 380;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 60, cardY, W - 120, 470, 36);
  ctx.fill();

  ctx.fillStyle = tone.soft;
  roundRect(ctx, 100, cardY + 40, 210, 56, 28);
  ctx.fill();
  ctx.fillStyle = tone.accent;
  ctx.font = '700 28px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText(meta.label, 128, cardY + 78);

  ctx.fillStyle = '#0F1F2E';
  ctx.font = '800 84px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  const plainLines = wrap(ctx, i.plain, W - 240, 2);
  plainLines.forEach((line, n) => ctx.fillText(line, 100, cardY + 210 + n * 100));

  ctx.fillStyle = '#5A6B7C';
  ctx.font = '400 30px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  const sumLines = wrap(ctx, i.summary, W - 200, 3);
  sumLines.forEach((line, n) => ctx.fillText(line, 100, cardY + 340 + n * 46));

  // 下一步
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 32px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText('下一步怎么做', 80, 930);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '400 32px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  wrap(ctx, i.nextStep, W - 160, 3).forEach((line, n) => ctx.fillText(line, 80, 986 + n * 50));

  // 免责
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '400 24px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  wrap(ctx, '以上内容基于已告知信息做出的核保预判，仅供参考；是否承保及承保条件以保险公司出具的正式文件为准。', W - 160, 3)
    .forEach((line, n) => ctx.fillText(line, 80, 1210 + n * 38));

  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.font = '400 22px -apple-system, "PingFang SC", "Microsoft Yahei", sans-serif';
  ctx.fillText(`zptheme.com · ${BRAND_NAME} v${APP_VERSION}`, 80, 1370);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) throw new Error('图卡生成失败');
  return blob;
}

export function posterFileName(conclusion: UwConclusion, disease: string): string {
  const safe = disease.replace(/[\\/:*?"<>|\s]/g, '').slice(0, 12) || '核保';
  return `核保结论_${safe}_${CONCLUSION_META[conclusion].label}.png`;
}

async function blobToBase64(blob: Blob): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取图卡失败'));
    reader.readAsDataURL(blob);
  });
}

/**
 * 优先直连微信：Android APP 把 PNG 写入应用缓存，再交原生 WeChatSharePlugin 唤起微信好友选择页；
 * 否则尝试系统分享（支持 share files 时），最后保存图卡到下载目录 / 原生另存为。
 */
export async function shareOrSavePoster(
  blob: Blob,
  filename: string,
  caption = '核保结论图卡 · 仅供参考，正式结论以保险公司为准',
): Promise<'wechat' | 'shared' | 'saved'> {
  if (isTauri() && isAndroid()) {
    try {
      const data = await blobToBase64(blob);
      const path = await tauriInvoke<string>('save_share_cache_file', { filename, data });
      await tauriInvoke<void>('share_image_to_wechat', { path, text: caption });
      return 'wechat';
    } catch {
      // 微信未安装 / 无法唤起：继续走系统分享或保存，不重复报错
    }
  }
  const { saveBytes } = await import('./export');
  const file = new File([blob], filename, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: '核保结论图卡' });
      return 'shared';
    } catch {
      // 用户取消或无可用目标：落到保存，不重复报错
    }
  }
  const r = await saveBytes(blob, filename, 'image/png');
  if (r.ok) return 'saved';
  throw new Error(r.error ?? (r.cancelled ? '已取消保存' : '保存失败'));
}
