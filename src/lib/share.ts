// 内容分享：复制优先 + 系统分享（微信等）兜底
//
// 设计口径：
//   ① 一律先复制到剪贴板 —— 这是最可靠的「分享到微信」路径：用户打开微信粘贴即可，
//      不依赖微信 SDK / AppID / 签名证书一致性。
//   ② APP（Tauri Android）尝试调起系统分享面板（ACTION_SEND 的 intent URI），
//      用户可直接选微信；失败也不影响已复制的内容。
//   ③ 网页端用 Web Share API（手机浏览器普遍支持），失败同样静默降级。
//
// ⚠️ 所有函数都不得抛异常到 UI：分享是「锦上添花」，失败时至少保证已复制。
// EXPORTS: shareText, shareWithToast, buildShareText
import { toast } from 'sonner';
import { copyText } from './clipboard';
import { isTauri } from './platform';

/** 把任意对象拼成便于阅读/粘贴的分享文本 */
export function buildShareText(title: string, fields: [string, string | number | null | undefined][], footer?: string): string {
  const lines: string[] = [`【${title}】`, ''];
  for (const [k, v] of fields) {
    const val = v == null || v === '' ? '—' : String(v);
    lines.push(`${k}：${val}`);
  }
  if (footer) {
    lines.push('', footer);
  }
  return lines.join('\n');
}

/** 调起系统分享面板。返回是否成功调起（不代表用户真的分享了）。 */
async function invokeSystemShare(text: string, title?: string): Promise<boolean> {
  if (isTauri()) {
    try {
      // Android ACTION_SEND 的 intent URI：opener 插件交给系统，弹出分享面板（含微信）。
      // encodeURIComponent 保证中文/换行不被截断；newline 用 %0A。
      const subject = encodeURIComponent(title || '核保参考');
      const body = encodeURIComponent(text);
      const intent = `intent:?action=android.intent.action.SEND&type=text%2Fplain&android.intent.extra.SUBJECT=${subject}&android.intent.extra.TEXT=${body}&end`;
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(intent);
      return true;
    } catch {
      return false;
    }
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title: title || '核保参考', text });
      return true;
    }
  } catch {
    /* 用户取消分享也会走到这里，视为未分享但内容已复制 */
  }
  return false;
}

/**
 * 分享文本：先复制（必做），再尝试系统分享面板（尽力而为）。
 * 返回 { copied, shared }，由调用方决定提示文案。
 */
export async function shareText(text: string, title?: string): Promise<{ copied: boolean; shared: boolean }> {
  if (!text) return { copied: false, shared: false };
  const copied = await copyText(text).catch(() => false);
  const shared = copied ? await invokeSystemShare(text, title) : false;
  return { copied, shared };
}

/** 分享 + 统一提示：已复制一定提示；系统分享成功另给反馈，失败引导去微信粘贴。 */
export async function shareWithToast(text: string, title?: string, okMsg = '已复制，可粘贴到微信'): Promise<void> {
  const { copied, shared } = await shareText(text, title);
  if (!copied) {
    toast.error('复制失败，请长按选中文字手动复制');
    return;
  }
  if (shared) {
    toast.success('已复制并打开分享面板，选择微信即可发送');
  } else {
    toast.success(okMsg);
  }
}
