// 统一剪贴板写入：APP / WebView / 手机浏览器都能用
//
// 三段式降级（顺序即可靠性，从高到低）：
//   ① **Tauri 原生剪贴板**（APP 端）：走系统剪贴板，不依赖 WebView 的剪贴板权限。
//      这是 APP 端唯一稳的一条 —— Android/iOS 的 WebView 里 navigator.clipboard
//      常因非安全上下文而 undefined，或被内核以 NotAllowedError 拒绝。
//   ② 现代异步 API：安全上下文（https / localhost）下 navigator.clipboard.writeText。
//   ③ 兜底：临时 textarea + document.execCommand('copy')，
//      这条在 iOS WebView / Android WebView 上可用。
// 三条都失败才返回 false，由调用方提示「请长按选中手动复制」，不再出现「提示成功但剪贴板是空的」。
//
// ⚠️ 插件是**动态 import**：只打进 Tauri 包的 chunk，浏览器端不会为它多打一个请求。
//    isTauri 判定与提醒通知同一口径（`__TAURI_INTERNALS__`，不用 @tauri-apps/api 的 isTauri()，
//    后者在部分版本会额外引入 ipc 依赖）。
// EXPORTS: copyText, copyWithToast
import { toast } from 'sonner';

/** 是否运行在 Tauri 壳内（APP / 桌面端）。与 lib/notify.ts 同一判定口径。 */
function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * 写入剪贴板，返回是否成功。绝不抛异常。
 * @param text 要复制的纯文本
 * @param label 剪贴板标签，仅 Android 生效（长按粘贴时的来源名），可忽略
 */
export async function copyText(text: string, label?: string): Promise<boolean> {
  if (!text) return false;

  // 1) Tauri 原生剪贴板：APP 端最可靠的一条（系统 API，不看 WebView 权限）
  if (isTauri()) {
    try {
      const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
      await writeText(text, label ? { label } : undefined);
      return true;
    } catch {
      /* 插件未注册 / 非桌面平台 → 继续走 Web 两条链路 */
    }
  }

  // 2) 现代异步 API：仅安全上下文可用；即使存在也可能被权限拒绝，失败后继续降级
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 权限被拒 / 内核不支持 → 走兜底 */
  }

  // 3) 兜底：临时 textarea + execCommand
  //    readonly 避免 iOS 弹出软键盘；fixed + 极小尺寸避免页面滚动跳动；用完恢复原选区
  let ta: HTMLTextAreaElement | null = null;
  const sel = typeof document !== 'undefined' ? document.getSelection() : null;
  const savedRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
  try {
    ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.setAttribute('aria-hidden', 'true');
    ta.setAttribute('tabindex', '-1');
    ta.style.cssText =
      'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;outline:0;box-shadow:none;background:transparent;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    return ok;
  } catch {
    return false;
  } finally {
    if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
    // 恢复用户原本的选中内容（复制不该顺手清掉人家选中的文字）
    if (savedRange && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
  }
}

/** 复制并对结果给出统一提示（成功/失败都提示，失败时明确告诉用户手动复制） */
export async function copyWithToast(text: string, okMsg = '已复制'): Promise<boolean> {
  const ok = await copyText(text);
  if (ok) toast.success(okMsg);
  else toast.error('复制失败，请长按选中文字手动复制');
  return ok;
}
