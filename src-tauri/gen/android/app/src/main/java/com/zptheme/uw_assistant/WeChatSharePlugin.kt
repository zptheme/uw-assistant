package com.zptheme.uw_assistant

import android.app.Activity
import android.content.ClipData
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class ShareTextArgs {
  lateinit var text: String
  var title: String? = null
}

@InvokeArg
class ShareImageArgs {
  lateinit var path: String
  var text: String? = null
}

/**
 * 微信直连分享：点击「分享微信」时直接唤起微信的分享好友界面，不再先弹系统分享面板。
 * 优先使用微信公开的分享 Activity（ShareImgUI），失败后再用包名定向 Intent 兜底；
 * 两种方式都不可用时返回 wechat_unavailable，由前端降级到系统分享 / 复制。
 */
@TauriPlugin
class WeChatSharePlugin(private val activity: Activity) : Plugin(activity) {
  private val wechatPackage = "com.tencent.mm"
  private val wechatShareActivity = "com.tencent.mm.ui.tools.ShareImgUI"

  private fun openInWeChat(intent: Intent): Boolean {
    val explicit = Intent(intent).apply {
      component = ComponentName(wechatPackage, wechatShareActivity)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    if (tryStart(explicit)) return true

    val packaged = Intent(intent).apply {
      setPackage(wechatPackage)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    return tryStart(packaged)
  }

  private fun tryStart(intent: Intent): Boolean {
    return try {
      activity.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  @Command
  fun shareText(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(ShareTextArgs::class.java)
      if (args.text.isBlank()) {
        invoke.reject("分享内容不能为空")
        return
      }
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, args.text)
        if (!args.title.isNullOrBlank()) {
          putExtra(Intent.EXTRA_SUBJECT, args.title)
        }
      }
      if (openInWeChat(intent)) {
        invoke.resolve()
      } else {
        invoke.reject("wechat_unavailable")
      }
    } catch (e: Exception) {
      invoke.reject(e.message ?: "无法唤起微信")
    }
  }

  @Command
  fun shareImage(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(ShareImageArgs::class.java)
      val file = File(args.path)
      if (!file.exists()) {
        invoke.reject("分享图片不存在")
        return
      }
      val uri: Uri = FileProvider.getUriForFile(
        activity.applicationContext,
        activity.packageName + ".fileprovider",
        file
      )
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        if (!args.text.isNullOrBlank()) {
          putExtra(Intent.EXTRA_TEXT, args.text)
        }
        clipData = ClipData.newRawUri("image", uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      if (openInWeChat(intent)) {
        invoke.resolve()
      } else {
        invoke.reject("wechat_unavailable")
      }
    } catch (e: Exception) {
      invoke.reject(e.message ?: "无法唤起微信")
    }
  }
}