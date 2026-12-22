// 数据导出工具：CSV / XLSX / PDF / PNG
//
// ⚠️ 重依赖（xlsx ≈ 806 KB、html2canvas ≈ 195 KB、jspdf）**一律用时才动态 import**。
//    原因：首屏落地页（数据看板）只用到 exportRowsToCsv —— 一个纯字符串拼接函数，
//    而此前三个重依赖写在文件顶部，任何 import 本模块的页面（含首屏）都要额外下载并解析
//    近 1 MB 与当前操作无关的代码。现在 CSV 这个零依赖函数保持**同步**返回，
//    XLSX / PDF / PNG / 读表因为要现加载对应库，改成 async（调用方 await 即可）。
//
// ⚠️ 落盘必须走 saveBytes（唯一出口）：桌面端安装成 exe 后，WebView2 里 <a download> 的点击
//    **不会触发任何下载事件**，页面提示「已导出」而磁盘上一个文件都没有。Tauri 下的正确做法
//    是弹原生「另存为」取路径 → 把字节以 Base64 交给 Rust 命令写盘 → 提示真实保存位置。
//
// ⚠️ 不再提供 JSON 导出（downloadJson 已删）：导出的东西要么是给人看的表格（CSV / Excel），
//    要么是要打印的报告（PDF）。JSON 只方便程序读，对代理人没有用途，却最容易把整库个人信息
//    原样带出去。清单导出一律走 CSV / Excel，整库备份走 .db。
// EXPORTS: downloadBytes, downloadCsv, exportRowsToCsv, exportRowsToXlsx, exportHeaderToXlsx,
//          saveWorkbook, exportRowsToPdf, captureToPng, parseTableFile

import { toast } from 'sonner';
import { isTauri, tauriInvoke } from './platform';

/* ------------------------------------------------------------------ *
 * 落盘（浏览器下载 / 桌面原生另存为）
 * ------------------------------------------------------------------ */

export interface SaveOutcome {
  ok: boolean;
  /** 最终落盘路径，仅原生保存返回 */
  path?: string;
  /** 用户在「另存为」里点了取消 */
  cancelled?: boolean;
  error?: string;
}

/** 原生保存对话框在移动端不存在（Android / iOS WebView），直接落到下载目录 */
function isMobileShell(): boolean {
  return typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let out = '';
  // 分块拼字符串：一次 apply 几十万参数会爆调用栈
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    out += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return btoa(out);
}

async function askSavePath(defaultPath: string, filename: string): Promise<string | null> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.') + 1).toLowerCase() : '';
  return save({
    defaultPath,
    filters: ext ? [{ name: `${ext.toUpperCase()} 文件`, extensions: [ext] }] : undefined,
  });
}

/** 唯一落盘出口：Tauri 走原生另存为 + Rust 写盘，其余走浏览器下载 */
export async function saveBytes(bytes: BlobPart, filename: string, mime: string): Promise<SaveOutcome> {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });

  if (!isTauri()) {
    triggerWebDownload(blob, filename);
    return { ok: true };
  }

  try {
    // 默认路径由 Rust 拼接（Windows 原生对话框只认反斜杠路径，前端拼容易出错）
    const defaultPath = await tauriInvoke<string>('default_save_path', { filename }).catch(() => filename);
    const target = isMobileShell() ? defaultPath : await askSavePath(defaultPath, filename);
    if (!target) return { ok: false, cancelled: true };
    const saved = await tauriInvoke<string>('save_binary_file', { path: target, data: await blobToBase64(blob) });
    return { ok: true, path: saved || target };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** 落盘结果提示：桌面端必须告诉用户文件在哪，否则「导出成功」仍然是笔糊涂账 */
function reportSave(r: SaveOutcome, filename: string): void {
  if (r.ok && r.path) toast.success(`已保存 ${filename} 到 ${r.path}`, { duration: 6000 });
  else if (r.ok) return;
  else if (!r.cancelled) toast.error(`导出失败：${r.error ?? '未知错误'}`);
}

function triggerWebDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // ⚠️ 立即 revoke 会让 Safari / 火狐取消尚未开始的下载，延迟释放
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 同步导出入口的统一包装：不阻塞调用方，结果自己 toast */
function fireSave(bytes: BlobPart, filename: string, mime: string): void {
  void saveBytes(bytes, filename, mime).then((r) => reportSave(r, filename));
}

export function downloadBytes(bytes: BlobPart, filename: string, mime: string): void {
  fireSave(bytes, filename, mime);
}

/** CSV 行分隔符：Excel 在 Windows 下对 LF 兼容性差，统一 CRLF */
const CSV_EOL = '\r\n';

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadCsv(rows: Record<string, unknown>[], filename: string, emptyHint = '（无数据）'): void {
  // ⚠️ 此前空数组直接 return —— 用户点了「导出」却什么都不发生，看起来像功能坏了。
  //    与 Excel 导出（空表写「（无数据）」）保持一致：照样出一个文件说明为什么没内容。
  let lines: string[];
  if (rows.length === 0) {
    lines = [csvCell(emptyHint)];
  } else {
    const headers = Object.keys(rows[0]);
    lines = [headers.map(csvCell).join(',')];
    rows.forEach((r) => lines.push(headers.map((h) => csvCell(r[h])).join(',')));
  }
  // 加 BOM 以便 Excel 正确识别 UTF-8
  downloadBytes('\uFEFF' + lines.join(CSV_EOL), filename, 'text/csv;charset=utf-8');
}

// 导出二维数组为 CSV（含 BOM，Excel 可直接打开）
export function exportRowsToCsv(filename: string, rows: (string | number)[][]): void {
  const lines = rows.map((r) => r.map(csvCell).join(','));
  downloadBytes('\uFEFF' + lines.join(CSV_EOL), filename, 'text/csv;charset=utf-8');
}

/** 显示宽度：CJK 字符按 2 个字符宽估算，用于自动列宽 */
function visualWidth(v: unknown): number {
  const s = v === null || v === undefined ? '' : String(v);
  let w = 0;
  for (const ch of s) {
    w += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  }
  return w;
}

/** xlsx 工作簿类型（仅类型引用，运行时零成本） */
type XlsxWorkbook = import('xlsx').WorkBook;

/**
 * 写好的工作簿落盘。
 * ⚠️ 不能用 XLSX.writeFile：它在浏览器环境内部就是 <a download>，桌面端点了没反应。
 */
export async function saveWorkbook(wb: XlsxWorkbook, filename: string): Promise<void> {
  const XLSX = await import('xlsx');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  reportSave(await saveBytes(new Uint8Array(buf), filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), filename);
}

export async function exportRowsToXlsx(rows: Record<string, unknown>[], sheetName: string, filename: string): Promise<void> {
  const XLSX = await import('xlsx');
  // 空数据也要出一张表，否则 writeFile 会抛「工作表为空」
  const list = rows.length > 0 ? rows : [{ '（无数据）': '' }];
  const ws = XLSX.utils.json_to_sheet(list);
  const headers = Object.keys(list[0]);
  ws['!cols'] = headers.map((k) => {
    const sample = list.slice(0, 200).map((r) => visualWidth(r[k]));
    const width = Math.max(visualWidth(k), ...(sample.length > 0 ? sample : [0]));
    return { wch: Math.min(46, Math.max(8, width + 2)) };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  await saveWorkbook(wb, filename);
}

/**
 * 只有表头的 Excel 模板（导入模板专用）
 *
 * ⚠️ 刻意不写示例行：带示例数据的模板是最常见的脏数据来源 —— 用户填完忘了删那一行，
 *    一次导入就把「张三 / 示例年金保险」写进真实档案。模板只给列名，填写规则写在页面 hint 里。
 */
export async function exportHeaderToXlsx(columns: string[], sheetName: string, filename: string): Promise<void> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet([columns]);
  ws['!cols'] = columns.map((k) => ({ wch: Math.min(46, Math.max(8, visualWidth(k) + 2)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  await saveWorkbook(wb, filename);
}

/* ------------------------------------------------------------------ *
 * PDF 报告（中文安全）
 *
 * jsPDF 内置字体只有 Helvetica，不含任何中文字形 —— 直接 doc.text() /
 * autoTable 会把中文全部渲染成乱码。因此这里改为：
 *   HTML 排版（用系统字体渲染中文） → html2canvas 栅格化 → jsPDF 贴图。
 * 代价是文字不可选中，换来的是中文/emoji/表格样式 100% 正确。
 * 分页策略：按行高测量结果切页，续页重复表头，页脚带页码。
 * ------------------------------------------------------------------ */

/** 与 A4 纵向可打印宽度（186mm）对应的 96dpi 像素比 */
const PX_PER_MM = 794 / 186;
/** 栅格倍数：2 倍保证文字边缘清晰 */
const PDF_SCALE = 2;
/** 页边距（mm） */
const PDF_MARGIN = 12;
const REPORT_FONT =
  '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Noto Sans SC",-apple-system,"Segoe UI",Roboto,sans-serif';
const CELL_CSS =
  'border:1px solid #d7dee8;padding:5px 7px;font-size:12px;line-height:1.5;vertical-align:top;word-break:break-word;';

export interface PdfReportOptions {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number)[][];
  filename: string;
  /** 表格下方补充说明（口径、免责声明等），逐条列出 */
  footnotes?: string[];
  /** 页脚左侧签名（如「服务顾问：张三 ｜ 13800000000」） */
  signature?: string;
  /** 列多时用横向 */
  orientation?: 'portrait' | 'landscape';
}

function node(tag: string, css: string, text?: string): HTMLElement {
  const el = document.createElement(tag);
  el.style.cssText = css;
  if (text !== undefined) el.textContent = text;
  return el;
}

interface PageContext {
  first: boolean;
  last: boolean;
  pageNo: number;
  pageTotal: number;
  colWidths?: number[];
}

function buildReportPage(o: PdfReportOptions, rows: (string | number)[][], ctx: PageContext): HTMLElement {
  const page = node('div', `width:100%;box-sizing:border-box;background:#ffffff;color:#26303d;font-family:${REPORT_FONT};`);

  if (ctx.first) {
    const head = node('div', 'margin-bottom:10px;border-bottom:2px solid #1e5ac8;padding-bottom:8px;');
    head.setAttribute('data-block', 'header');
    head.appendChild(node('div', 'font-size:20px;font-weight:700;color:#15233a;letter-spacing:.3px;', o.title));
    if (o.subtitle) head.appendChild(node('div', 'margin-top:4px;font-size:12px;color:#5b6b7f;line-height:1.6;', o.subtitle));
    head.appendChild(node('div', 'margin-top:4px;font-size:11px;color:#94a3b8;', `生成时间：${new Date().toLocaleString('zh-CN')}`));
    page.appendChild(head);
  }

  const table = node('table', `width:100%;border-collapse:collapse;${ctx.colWidths ? 'table-layout:fixed;' : ''}`);
  if (ctx.colWidths) {
    const cg = node('colgroup', '');
    for (const w of ctx.colWidths) {
      const col = node('col', '');
      col.style.width = `${w}px`;
      cg.appendChild(col);
    }
    table.appendChild(cg);
  }

  const htr = node('tr', '');
  for (const htxt of o.headers) {
    htr.appendChild(node('th', `${CELL_CSS}background:#eef4ff;color:#1e3a6e;font-weight:600;text-align:left;`, String(htxt)));
  }
  const thead = node('thead', '');
  thead.appendChild(htr);
  table.appendChild(thead);

  const tbody = node('tbody', '');
  if (rows.length === 0) {
    const tr = node('tr', '');
    const td = node('td', `${CELL_CSS}text-align:center;color:#94a3b8;`, '暂无数据');
    td.setAttribute('colspan', String(Math.max(1, o.headers.length)));
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    rows.forEach((r, i) => {
      const tr = node('tr', i % 2 === 1 ? 'background:#f8fafc;' : '');
      for (let ci = 0; ci < o.headers.length; ci++) {
        const v = r[ci];
        tr.appendChild(node('td', CELL_CSS, v === null || v === undefined ? '' : String(v)));
      }
      tbody.appendChild(tr);
    });
  }
  table.appendChild(tbody);
  page.appendChild(table);

  // 页脚：脚注只在末页渲染，页码每页都有
  const foot = node('div', 'margin-top:10px;');
  foot.setAttribute('data-block', 'footer');
  if (ctx.last && o.footnotes?.length) {
    for (const f of o.footnotes) foot.appendChild(node('div', 'font-size:11px;color:#5b6b7f;line-height:1.7;', `· ${f}`));
  }
  const bar = node('div', 'margin-top:6px;border-top:1px solid #e2e8f0;padding-top:6px;overflow:hidden;font-size:11px;color:#94a3b8;');
  bar.appendChild(node('span', 'float:left;', o.signature ?? ''));
  bar.appendChild(node('span', 'float:right;', `第 ${ctx.pageNo} / ${ctx.pageTotal} 页`));
  foot.appendChild(bar);
  page.appendChild(foot);

  return page;
}

export async function exportRowsToPdf(opts: PdfReportOptions): Promise<void> {
  // 两个库都在这一步才加载（PDF 是低频操作，不该让所有页面为它买单）
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
  const orientation = opts.orientation ?? 'portrait';
  const pageWmm = orientation === 'landscape' ? 297 : 210;
  const pageHmm = orientation === 'landscape' ? 210 : 297;
  const contentWmm = pageWmm - PDF_MARGIN * 2;
  const widthPx = Math.round(contentWmm * PX_PER_MM);
  const contentHpx = Math.round((pageHmm - PDF_MARGIN * 2) * PX_PER_MM);

  const host = document.createElement('div');
  // ⚠️ 不能用 display:none / opacity:0（量不到高、截图全透明），靠 left 移出视口
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${widthPx}px;background:#ffffff;pointer-events:none;z-index:-1;`;
  document.body.appendChild(host);

  try {
    /* 1) 先用整张表量出行高与列宽 */
    const probe = buildReportPage(opts, opts.rows, { first: true, last: true, pageNo: 1, pageTotal: 1 });
    host.appendChild(probe);
    const headerH = probe.querySelector('[data-block="header"]')?.getBoundingClientRect().height ?? 0;
    const theadH = probe.querySelector('thead')!.getBoundingClientRect().height;
    const footEl = probe.querySelector('[data-block="footer"]') as HTMLElement | null;
    const footH = footEl ? footEl.getBoundingClientRect().height + 10 : 0;
    const colWidths = [...probe.querySelectorAll('thead th')].map((th) => Math.round(th.getBoundingClientRect().width));
    const rowHs = [...probe.querySelectorAll('tbody tr')].map((tr) => tr.getBoundingClientRect().height);
    probe.remove();

    /* 2) 按行切页（续页重复表头，末页预留脚注高度） */
    const pageBody = contentHpx - footH - theadH;
    const pages: number[][] = [];
    let cur: number[] = [];
    let remaining = pageBody - headerH;
    for (let i = 0; i < opts.rows.length; i++) {
      const rh = rowHs[i] ?? 24;
      if (cur.length > 0 && rh > remaining) {
        pages.push(cur);
        cur = [];
        remaining = pageBody;
      }
      cur.push(i);
      remaining -= rh;
    }
    pages.push(cur);

    /* 3) 逐页渲染 → 贴进 PDF */
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation });
    for (let p = 0; p < pages.length; p++) {
      const el = buildReportPage(opts, pages[p].map((i) => opts.rows[i]), {
        first: p === 0,
        last: p === pages.length - 1,
        pageNo: p + 1,
        pageTotal: pages.length,
        colWidths,
      });
      host.appendChild(el);
      const canvas = await html2canvas(el, { scale: PDF_SCALE, backgroundColor: '#ffffff', logging: false });
      el.remove();
      const imgHmm = canvas.height / PDF_SCALE / PX_PER_MM;
      if (p > 0) doc.addPage();
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', PDF_MARGIN, PDF_MARGIN, contentWmm, imgHmm);
    }
    // doc.save() 内部同样是 <a download>，桌面端不落盘 → 取字节走统一保存
    const buf = doc.output('arraybuffer') as ArrayBuffer;
    await saveBytes(new Uint8Array(buf), opts.filename, 'application/pdf').then((r) => reportSave(r, opts.filename));
  } finally {
    host.remove();
  }
}

export async function captureToPng(el: HTMLElement, filename: string): Promise<void> {
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(el, { backgroundColor: '#ffffff', scale: 2, useCORS: true });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    toast.error('截图失败，请重试');
    return;
  }
  reportSave(await saveBytes(blob, filename, 'image/png'), filename);
}

// 读取 Excel/CSV 文件为对象数组（首行为表头）
export async function parseTableFile(file: File): Promise<Record<string, unknown>[]> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const isText = /\.(csv|txt)$/i.test(file.name);
  const wb = isText
    // raw: true —— CSV/TSV 不做类型猜测：电话号码不会被转成 1.38E+10、
    // 日期原文（2025/1/10）也不会被 SheetJS 转成带时区误差的序列号。
    ? XLSX.read(decodeCsvBytes(buf), { type: 'string', raw: true })
    // cellNF: true 必须开 —— 否则单元格的数字格式（z）在读入时就被丢掉，
    // 后面就无从判断「这个数字是日期还是金额」，Excel 日期只能以序列号形态漏进业务数据。
    : XLSX.read(buf, { type: 'array', cellNF: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  stringifyDateCells(XLSX, sheet);
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  // 文本日期统一成 YYYY-MM-DD，调用方拿到的永远是能直接入库的格式
  return rows.map((r) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) out[k] = normalizeDateLike(v);
    return out;
  });
}

/** 工作表里可能出现的单元格（只用到日期判定需要的字段） */
interface RawCell {
  t?: string;
  v?: unknown;
  z?: string;
  w?: string;
}

/** xlsx 模块的类型（仅为类型引用，运行时零成本） */
type XlsxModule = typeof import('xlsx');

/**
 * 把「日期格式的数字单元格」就地换成 YYYY-MM-DD 文本。
 *
 * ⚠️ 为什么不用 SheetJS 的 `cellDates: true`：它把 Excel 日期序列号转 JS Date 时会差一天
 *    （序列号 29353 本该是 1980-05-12，转出来是 1980-05-11T15:59:17Z，再按本地时区格式化就成了 05-11）。
 *    `SSF.parse_date_code` 是精确的「序列号 → 年月日」换算，不受浏览器时区影响。
 *    不做这一步的话，导入后生日/生效日期就是 29353.000497685185 这种「乱码数字」。
 */
function stringifyDateCells(XLSX: XlsxModule, sheet: Record<string, unknown>): void {
  const ref = sheet['!ref'];
  if (typeof ref !== 'string') return;
  const range = XLSX.utils.decode_range(ref);
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const raw = sheet[XLSX.utils.encode_cell({ r, c })];
      if (!raw || typeof raw !== 'object') continue;
      const cell = raw as RawCell;
      const v = cell.v;
      if (cell.t === 'd' && v instanceof Date) {
        // 内存里构造的工作表可能带 Date：按 UTC 字段取（SheetJS 就是这么建的）
        cell.t = 's';
        cell.v = `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())}`;
        delete cell.w;
        continue;
      }
      if (cell.t !== 'n' || typeof v !== 'number' || !isDateFormat(cell.z)) continue;
      if (v <= 0 || v > 2958465) continue; // Excel 日期上限 9999-12-31
      const d = XLSX.SSF.parse_date_code(v);
      if (!d) continue;
      const withTime = /[hs]/i.test(cell.z ?? '') && (d.H !== 0 || d.M !== 0);
      cell.t = 's';
      cell.v = `${d.y}-${pad2(d.m)}-${pad2(d.d)}${withTime ? ` ${pad2(d.H)}:${pad2(d.M)}` : ''}`;
      delete cell.w;
    }
  }
}

/** 数字格式里含年月日/时分秒即视作日期格式（排除纯数字、百分比、货币等） */
function isDateFormat(z?: string): boolean {
  if (!z) return false;
  const s = z.replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"/g, '').replace(/\\/g, '');
  return /[ymdhs]/i.test(s);
}
const pad2 = (n: number) => String(n).padStart(2, '0');

function normalizeDateLike(v: unknown): unknown {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())}`;
  if (typeof v === 'string') {
    const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]|$)/.exec(v.trim());
    if (m) return `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
  }
  return v;
}

/** 编码探测：UTF-8 BOM → UTF-8（严格） → GBK 兜底 */
function decodeCsvBytes(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gbk').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}
