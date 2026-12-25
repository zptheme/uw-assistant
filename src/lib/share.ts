// 内容分享：复制兜底 + 微信直连（Android）+ 系统分享降级
//
// 设计口径：
//   ① 先复制到剪贴板 —— 最可靠的兜底：即使微信未安装/唤起失败，用户也能直接粘贴。
//   ② Android APP：先调用原生 WeChatSharePlugin 直接唤起微信的分享好友界面，
//      用户选好友即可发送（第三方 App 无法替用户点最后一步「发送」）。
//   ③ 微信不可用或非 Android 环境：退回系统分享面板（Tauri intent / Web Share API）。
//
// ⚠️ 所有函数都不得抛异常到 UI：分享是「锦上添花」，失败时至少保证已复制。
// EXPORTS: shareText, shareWithToast, buildShareText
import { toast } from 'sonner';
import { copyText } from './clipboard';
import { isAndroid, isTauri, tauriInvoke } from './platform';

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

/** 直接唤起微信分享好友界面（仅 Android APP 可用）。返回是否成功唤起。 */
async function invokeWeChatShare(text: string, title?: string): Promise<boolean> {
  if (!isTauri() || !isAndroid()) return false;
  try {
    await tauriInvoke<void>('share_to_wechat', { text, title: title || '核保参考' });
    return true;
  } catch {
    return false;
  }
}

/** 调起系统分享面板（微信直连失败时的兜底）。返回是否成功调起（不代表用户真的分享了）。 */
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
 * 分享文本：先复制（必做），再尝试微信直连，最后退回系统分享。
 * 返回 { copied, wechat, shared }，由调用方决定提示文案。
 */
export async function shareText(text: string, title?: string): Promise<{ copied: boolean; wechat: boolean; shared: boolean }> {
  if (!text) return { copied: false, wechat: false, shared: false };
  const copied = await copyText(text).catch(() => false);
  const wechat = await invokeWeChatShare(text, title);
  if (wechat) return { copied, wechat: true, shared: false };
  const shared = copied ? await invokeSystemShare(text, title) : false;
  return { copied, wechat: false, shared };
}

/** 分享 + 统一提示：优先微信直连，失败退回系统分享，再失败引导去微信粘贴。 */
export async function shareWithToast(text: string, title?: string, okMsg = '已复制，可粘贴到微信'): Promise<void> {
  const { copied, wechat, shared } = await shareText(text, title);
  if (wechat) {
    toast.success(copied ? '已复制并打开微信，选择好友即可发送' : '已打开微信，选择好友即可发送');
    return;
  }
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