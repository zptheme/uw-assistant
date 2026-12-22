type HapticPattern = number | number[];

/**
 * 触摸触觉反馈。移动端 / 安卓 WebView 有效；桌面浏览器或不支持的环境静默忽略。
 * 用于重要按钮点击、列表选择等轻量震动，提升触屏手感。
 */
export function haptic(pattern: HapticPattern = 10): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    /* 不支持的环境忽略 */
  }
}
