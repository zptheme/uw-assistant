package com.zptheme.uw_assistant

import android.content.Intent
import android.graphics.Rect
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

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

  /** 根页面防误退：2 秒内再次按返回才退出 */
  private var lastRootBackAt = 0L

  /** 冷启动点击系统通知时携带的载荷，等 Web 注册好处理器后再投递 */
  private var pendingNotificationTap: String? = null

  /** 防止 onCreate/onNewIntent 重复投递同一张通知（短时间内的同动作只送一次） */
  private var lastNotificationDelivered = ""
  private var lastNotificationAt = 0L

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    // 返回键统一交给 Web 浮层栈优先消费；没有浮层时再走 WebView 历史 / 根页面双击退出。
    // 注册在 super.onCreate 之后，优先级高于 WryActivity 默认的 canGoBack 回调。
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        handleBack()
      }
    })

    captureNotificationIntent(intent)

    // insets 分发发生在首帧之后，等 decorView 上树再挂监听
    window.decorView.post { observeIme() }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    // 暖启动：通知插件会触发 onAction，但插件桥接可能丢 extra；
    // 这里同样按通知 id/动作投递给 Web，由 Web 用本地映射补齐载荷并去重。
    captureNotificationIntent(intent)
  }

  /** 冷/暖启动：把通知 id 与动作转给 Web；优先附上插件写入的原始 JSON（若有） */
  private fun captureNotificationIntent(intent: Intent?) {
    try {
      if (intent == null) return
      val id = intent.getIntExtra("NotificationId", Int.MIN_VALUE)
      val raw = intent.getStringExtra("LocalNotficationObject")
      if (raw == null && id == Int.MIN_VALUE) return
      val action = intent.getStringExtra("NotificationUserAction") ?: "tap"
      val payload = JSONObject()
        .put("actionId", action)
      if (raw != null) {
        payload.put("notification", JSONObject(raw))
      } else {
        payload.put("notification", JSONObject.NULL)
      }
      if (id != Int.MIN_VALUE) {
        payload.put("notificationId", id)
        if (raw != null) {
          try {
            val n = JSONObject(raw)
            if (!n.has("id")) n.put("id", id)
            payload.put("notification", n)
          } catch (_: Exception) {
            // raw 解析失败时仍保留顶层 notificationId
          }
        }
      }
      val serialized = payload.toString()
      val key = "$action|$id|$serialized"
      val now = SystemClock.elapsedRealtime()
      if (key == lastNotificationDelivered && now - lastNotificationAt < 1500) return
      lastNotificationDelivered = key
      lastNotificationAt = now
      pendingNotificationTap = serialized
      deliverPendingNotificationTap()
    } catch (_: Exception) {
      // 通知载荷格式异常不影响正常启动
    }
  }

  private fun deliverPendingNotificationTap(retry: Int = 0) {
    val payload = pendingNotificationTap ?: return
    val wv = webView ?: return
    if (retry > 60) return
    val js = "window.__onNativeNotificationTap ? (window.__onNativeNotificationTap(" +
      JSONObject.quote(payload) + "), true) : false"
    wv.evaluateJavascript(js) { result ->
      if (result == "true") {
        pendingNotificationTap = null
      } else if (retry < 60) {
        window.decorView.postDelayed({ deliverPendingNotificationTap(retry + 1) }, 250)
      }
    }
  }

  /** 系统返回键 / 侧滑返回：先关 Web 浮层；再退 WebView 历史；根页面双击退出 */
  private fun handleBack() {
    val wv = webView
    if (wv == null) {
      rootBackFallback()
      return
    }
    val js = "(function(){try{return window.__handleAndroidBack?window.__handleAndroidBack():'pass'}catch(e){return 'pass'}})()"
    wv.evaluateJavascript(js) { raw ->
      val result = raw?.trim('"') ?: "pass"
      if (result == "handled") return@evaluateJavascript
      if (wv.canGoBack()) {
        wv.goBack()
      } else {
        rootBackFallback()
      }
    }
  }

  private fun rootBackFallback() {
    val now = SystemClock.elapsedRealtime()
    if (now - lastRootBackAt in 0..2000) {
      lastRootBackAt = 0L
      finish()
    } else {
      lastRootBackAt = now
      Toast.makeText(this, "再按一次退出保鉴", Toast.LENGTH_SHORT).show()
    }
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
    if (pendingNotificationTap != null) deliverPendingNotificationTap()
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
