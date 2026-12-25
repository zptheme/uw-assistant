// 病历 / 检查报告附件：图片与 PDF。
// - 图片：本地压缩为长边 1600px JPEG data URL；
// - PDF：文字型优先提取文本（token 更省、可交给纯文本模型）；扫描件按页渲染为图片（最多取前 6 页）。
// 只随本次提问发给用户在设置里配置的模型，不写入本机数据库。
// EXPORTS: ReportImage, MAX_REPORT_IMAGES, readReportImage, readReportFile, readReportFileInfo
export interface ReportImage {
  id: string;
  name: string;
  /** 图片 data URL；文字型 PDF 为空字符串 */
  dataUrl: string;
  /** 文字型 PDF 提取出的正文（有值时优先按文本发送，不占用视觉额度） */
  text?: string;
}

export const MAX_REPORT_IMAGES = 6;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片无法读取，请换一张照片或截图'));
    img.src = url;
  });
}

function makeId(): string {
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/jpeg', 0.84);
}

/** 相册 / 拍照选择的报告图片 → 长边不超过 1600px 的 JPEG data URL（保留文字清晰度） */
export async function readReportImage(file: File): Promise<ReportImage> {
  if (file.size > 15 * 1024 * 1024) throw new Error('单张图片请控制在 15MB 以内');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error('图片尺寸异常');
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前环境无法处理图片');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { id: makeId(), name: file.name || '报告照片', dataUrl: canvasToDataUrl(canvas) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * PDF 报告读取：
 * 1）先取前 maxPages 页文字；若累计到足够正文（≥80 个有效字符），按「文字版 PDF」返回 1 个文本附件（不渲染图片）；
 * 2）否则视为扫描件，逐页渲染为图片（最多 maxPages 页）。
 */
async function readReportPdf(file: File, maxPages: number): Promise<{ images: ReportImage[]; totalPages: number }> {
  if (file.size > 30 * 1024 * 1024) throw new Error('PDF 请控制在 30MB 以内');
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (workerMod as { default: string }).default;
  }
  const buf = await file.arrayBuffer();
  let doc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']> | null = null;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    if (doc.numPages === 0) throw new Error('PDF 中没有可读取的页面');
    const pages = Math.min(doc.numPages, Math.max(1, maxPages));
    const fileName = file.name || '检查报告.pdf';

    // 第一步：尝试提取文字，文字型 PDF 不必渲染成图片
    const textParts: string[] = [];
    for (let i = 1; i <= pages; i += 1) {
      try {
        const page = await doc.getPage(i);
        const tc = await page.getTextContent();
        const joined = tc.items
          .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
          .join(' ')
          .replace(/[ \t]+/g, ' ')
          .replace(/\s*\n\s*/g, '\n')
          .trim();
        if (joined) textParts.push(`第${i}页\n${joined}`);
      } catch {
        /* 单页文字提取失败则继续，稍后若总字数不足会走图片渲染 */
      }
    }
    const fullText = textParts.join('\n\n').trim();
    if (fullText.replace(/\s/g, '').length >= 80) {
      const text = fullText.slice(0, 12000);
      const suffix = doc.numPages > pages ? `（取前 ${pages} 页）` : '';
      return {
        images: [{ id: makeId(), name: `${fileName} 文字版${suffix}`, dataUrl: '', text }],
        totalPages: doc.numPages,
      };
    }

    // 第二步：扫描件 / 图片型 PDF → 逐页渲染成 JPEG
    const out: ReportImage[] = [];
    for (let i = 1; i <= pages; i += 1) {
      const page = await doc.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.min(2.2, 1600 / Math.max(vp1.width, vp1.height));
      const viewport = page.getViewport({ scale: Math.max(0.5, scale) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('当前环境无法处理 PDF 页面');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      out.push({ id: makeId(), name: `${fileName} 第${i}页`, dataUrl: canvasToDataUrl(canvas) });
    }
    return { images: out, totalPages: doc.numPages };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (/password|encrypted/i.test(raw)) throw new Error('该 PDF 有密码保护，请先解除密码或改为截图上传');
    throw new Error(`PDF 解析失败：${raw || '文件可能已损坏'}`);
  } finally {
    if (doc) void doc.destroy().catch(() => undefined);
  }
}

export interface ReportFileInfo {
  images: ReportImage[];
  /** 原始页数 / 张数（图片恒为 1） */
  total: number;
  /** 是否因页数上限被截断（PDF 超过剩余额度时为 true） */
  truncated: boolean;
}

/** 统一读取（带页数信息，界面据此决定是否提示「只取了前几页」） */
export async function readReportFileInfo(file: File, maxCount: number): Promise<ReportFileInfo> {
  const name = (file.name || '').toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  if (isPdf) {
    const { images, totalPages } = await readReportPdf(file, Math.max(1, maxCount));
    return { images, total: totalPages, truncated: totalPages > maxCount };
  }
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(name)) {
    return { images: [await readReportImage(file)], total: 1, truncated: false };
  }
  throw new Error('仅支持 JPG / PNG / WebP 图片或 PDF 报告');
}

/** 统一读取：图片返回 1 张，PDF 返回前 maxCount 页；不支持的格式给出明确提示 */
export async function readReportFile(file: File, maxCount: number): Promise<ReportImage[]> {
  return (await readReportFileInfo(file, maxCount)).images;
}