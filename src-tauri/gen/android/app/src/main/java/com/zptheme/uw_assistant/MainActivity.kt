package com.zptheme.uw_assistant

import android.graphics.Rect
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * 键盘适配（为什么必须写原生）：
 * targetSdk 35+ 起 Android 强制 edge-to-edge。不同 ROM 下 WebView 有两种表现：
 *   ① 不随键盘缩 —— visualViewport 不变，纯 Web 侧读不到键盘，必须靠原生 IME insets；
 *   ② 随键盘缩 —— visualViewport 已经变小，原生再推一次高度就会被扣两遍。
 *
 * 因此这里只推「键盘高度数值」给 Web（window.__nativeKb），由 use-visual-viewport.ts
 * 用 min(vv 收缩, 基线−kb) 统一成唯一高度来源，两条信号幂等、永不叠加。
 *
 * 关键护栏：kb 必须 clamp 到屏高 45% 以内。真机上曾因 getWindowVisibleDisplayFrame
 * 的差值把整屏高度当键盘推过去，配合 WebView 自缩 → 页面被裁成白屏。
 */
class MainActivity : TauriActivity() {
  private var webView: WebView? = null

  /** 上次推送的高度：-1 表示还没推过 */
  private var lastKb = -1

  /** 小于这个值一律当 0：手势条 / 地址栏抖动的几个像素不该反复触发类切换 */
  private val threshold = 90

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // insets 分发发生在首帧之后，等 decorView 上树再挂监听
    window.decorView.post { observeIme() }
  }

  /** 用 OnGlobalLayoutListener 而非 setOnApplyWindowInsetsListener：只读不接管，绝不打断 Tauri 的 insets 流程 */
  private fun observeIme() {
    val decor = window.decorView
    decor.viewTreeObserver.addOnGlobalLayoutListener {
      val kb = measureKeyboard(decor)
      if (kb != lastKb) {
        lastKb = kb
        pushKeyboardHeight(kb)
      }
    }
  }

  /** 两条来源取较大值：IME insets（Android 11+ 标准）+ visibleDisplayFrame 差值（旧 ROM 兜底），再 clamp 到屏高 45%
   *  注意：Android View 的 insets 是物理像素，Web 侧 visualViewport 是 CSS 像素；
   *  这里必须除以 density 再推给 Web，否则 3x 屏会把键盘高度放大 3 倍（页面被压成半屏、输入框与键盘间出现大片空白）。
   */
  private fun measureKeyboard(decor: View): Int {
    var imeKb = 0
    var bars = 0
    ViewCompat.getRootWindowInsets(decor)?.let { wi ->
      imeKb = wi.getInsets(WindowInsetsCompat.Type.ime()).bottom
      bars = wi.getInsets(WindowInsetsCompat.Type.systemBars()).bottom
    }
    val rect = Rect()
    decor.getWindowVisibleDisplayFrame(rect)
    val hidden = decor.rootView.height - rect.bottom

    // IME insets 含手势条，扣掉系统栏才是净键盘高度；旧 ROM 直接给可见区差值
    val raw = maxOf(imeKb - bars, hidden)
    // 护栏：键盘再大也不超过屏高 45%（软键盘通常 25~40%）。超了必是误判，
    // 宁可少扣也不能把整页裁成 0 高度白屏。
    val cap = (decor.rootView.height * 0.45f).toInt()
    val kbPx = raw.coerceIn(0, cap)
    val density = resources.displayMetrics.density.takeIf { it > 0f } ?: 1f
    val kbCss = Math.round(kbPx / density)
    return if (kbCss >= threshold) kbCss else 0
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    this.webView = webView
    // WebView 重建（热重启 / 系统回收）后补一次当前状态
    if (lastKb > 0) pushKeyboardHeight(lastKb)
  }

  /**
   * 只推数值与标记，不再写 --kb-height CSS 变量——高度统一由 Web 侧 use-visual-viewport
   * 依据 __nativeKb 与 visualViewport 取小得出，CSS 侧绝不再做第二次减法。
   */
  private fun pushKeyboardHeight(kb: Int) {
    val js = "(function(){var k=" + kb + ";" +
      "window.__nativeKb=k;" +
      "window.dispatchEvent(new Event('native-kb'));" +
      "})()"
    webView?.evaluateJavascript(js, null)
  }
}
