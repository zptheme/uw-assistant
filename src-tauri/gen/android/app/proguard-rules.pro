# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# 应用内更新：Kotlin 插件通过 JNI 按类名加载，R8 必须保留类名与命令方法
-keep class com.zptheme.uw_assistant.ApkInstallerPlugin { *; }
-keep class com.zptheme.uw_assistant.InstallApkArgs { *; }

# 微信直连分享：同样通过 JNI 按类名加载
-keep class com.zptheme.uw_assistant.WeChatSharePlugin { *; }
-keep class com.zptheme.uw_assistant.ShareTextArgs { *; }
-keep class com.zptheme.uw_assistant.ShareImageArgs { *; }

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile