use std::fs;
use std::future::Future;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tokio::sync::Notify;
#[cfg(not(mobile))]
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri::{AppHandle, Emitter, Manager};

const DB_FILE: &str = "uw-assistant.db";

/// 数据库文件位置：应用数据目录/uw-assistant.db（桌面与安卓各自对应系统目录）
fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(DB_FILE))
}

/// 读取 SQLite 文件（Base64 传输，首次运行返回 null）
#[tauri::command]
fn db_read(app: AppHandle) -> Result<Option<String>, String> {
    let path = db_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    use base64::Engine;
    Ok(Some(base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// 写入 SQLite 文件（先写临时文件再原子替换，避免中断导致损坏）
#[tauri::command]
fn db_write(app: AppHandle, data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| e.to_string())?;
    let path = db_path(&app)?;
    let tmp = path.with_extension("db.tmp");
    fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn db_delete(app: AppHandle) -> Result<(), String> {
    let path = db_path(&app)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn db_path_str(app: AppHandle) -> Result<String, String> {
    Ok(db_path(&app)?.to_string_lossy().to_string())
}

/// 具名副本的文件名白名单：只认 `uw-assistant` 前缀的同类文件，禁止任何路径分隔符，
/// 避免前端把名字拼成 `../../xxx` 写到任意位置（恢复前的 .bak 走的就是这条路）。
fn safe_named_file(name: &str) -> Result<String, String> {
    if name.is_empty() || name.len() > 64 {
        return Err("非法文件名".into());
    }
    if !name.starts_with("uw-assistant") {
        return Err("文件名必须以 uw-assistant 开头".into());
    }
    if name.contains("..") || name.contains('/') || name.contains('\\') || name.contains('\0') {
        return Err("文件名不允许包含路径分隔符".into());
    }
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_')) {
        return Err("文件名含非法字符".into());
    }
    Ok(name.to_string())
}

fn named_db_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let name = safe_named_file(name)?;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(name))
}

/// 读取具名副本（不存在返回 null）——恢复失败后用它把 .bak 读回来回滚
#[tauri::command]
fn db_named_read(app: AppHandle, name: String) -> Result<Option<String>, String> {
    let path = named_db_path(&app, &name)?;
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    use base64::Engine;
    Ok(Some(base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// 写入具名副本（先写临时文件再原子替换）
#[tauri::command]
fn db_named_write(app: AppHandle, name: String, data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| e.to_string())?;
    let path = named_db_path(&app, &name)?;
    let tmp = path.with_extension("bak.tmp");
    fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn db_named_delete(app: AppHandle, name: String) -> Result<(), String> {
    let path = named_db_path(&app, &name)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn db_named_path(app: AppHandle, name: String) -> Result<String, String> {
    Ok(named_db_path(&app, &name)?.to_string_lossy().to_string())
}

/// 导出文件的默认保存位置：<下载目录>/<文件名>
///
/// 前端用它拼「另存为」对话框的 defaultPath —— 路径拼接必须在 Rust 侧做，
/// Windows 的原生对话框只认反斜杠路径，前端用模板字符串拼很容易拼出 `/` 开头被拒绝的路径。
#[tauri::command]
fn default_save_path(app: AppHandle, filename: String) -> Result<String, String> {
    let dir = save_dir(&app)?;
    Ok(dir.join(filename).to_string_lossy().to_string())
}

/// 导出文件的目标目录：下载目录优先，取不到退回桌面（移动端退回公共目录）
fn save_dir(app: &AppHandle) -> Result<PathBuf, String> {
    // Android/iOS 上没有「下载目录」概念，公共目录下的 app 专属区才是可写且免权限的
    #[cfg(target_os = "android")]
    let dir = app.path().public_dir().map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "android"))]
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().desktop_dir())
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// 把导出内容写到用户选定的路径（Base64 传输，返回最终路径）
///
/// 为什么走 Base64 而不是 Vec<u8>：Tauri IPC 的载荷是 JSON，Vec<u8> 会被序列化成
/// 几十万个数字元素的数组（xlsx 几百 KB → 上百万元素），解析比写盘还慢。
#[tauri::command]
fn save_binary_file(path: String, data: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| e.to_string())?;
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&target, &bytes).map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

/// 把要分享的图卡临时写入应用缓存目录（供 Android FileProvider 交给微信）。
/// 每次先清空旧分享文件，避免缓存目录堆积；文件名只保留 ASCII 安全字符。
#[tauri::command]
fn save_share_cache_file(app: AppHandle, filename: String, data: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| e.to_string())?;
    let safe_name: String = filename
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '_' })
        .collect();
    let safe_name = if safe_name.is_empty() || safe_name == "." || safe_name == ".." {
        "share.png".to_string()
    } else {
        safe_name
    };
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("share");
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(safe_name);
    fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

/// 直接唤起微信分享文本：Android 走原生 WeChatSharePlugin，其余环境返回不支持由前端降级。
#[tauri::command]
fn share_to_wechat(app: AppHandle, text: String, title: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app
            .try_state::<AndroidWeChatHandle>()
            .ok_or_else(|| "微信分享组件未就绪".to_string())?;
        handle
            .0
            .run_mobile_plugin::<serde_json::Value>(
                "shareText",
                serde_json::json!({ "text": text, "title": title }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, text, title);
        Err("wechat_unavailable".into())
    }
}

/// 直接唤起微信分享图卡：先把 PNG 交给微信分享界面，失败由前端降级系统分享 / 保存。
#[tauri::command]
fn share_image_to_wechat(app: AppHandle, path: String, text: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app
            .try_state::<AndroidWeChatHandle>()
            .ok_or_else(|| "微信分享组件未就绪".to_string())?;
        handle
            .0
            .run_mobile_plugin::<serde_json::Value>(
                "shareImage",
                serde_json::json!({ "path": path, "text": text }),
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, path, text);
        Err("wechat_unavailable".into())
    }
}

const UPDATE_CANCELLED: &str = "update_cancelled";

/// 更新下载的取消信号：每次下载带一个递增 id，「取消下载」按 id 置位并唤醒等待中的请求。
/// 用 id 而不是布尔值，避免「刚点取消又马上重试」时旧取消信号误伤新下载。
#[derive(Clone, Default)]
struct UpdateDownloadState {
    cancel_id: Arc<AtomicU64>,
    notify: Arc<Notify>,
}

fn is_download_cancelled(state: &UpdateDownloadState, download_id: u64) -> bool {
    state.cancel_id.load(Ordering::SeqCst) == download_id
}

/// 等待一个异步操作完成，同时响应取消信号；返回 None 表示用户取消了下载。
async fn await_or_cancel<T>(
    state: &UpdateDownloadState,
    download_id: u64,
    fut: impl Future<Output = T>,
) -> Option<T> {
    use futures_util::future::{select, Either};
    use futures_util::pin_mut;

    pin_mut!(fut);
    loop {
        if is_download_cancelled(state, download_id) {
            return None;
        }
        let notified = state.notify.notified();
        pin_mut!(notified);
        match select(fut, notified).await {
            Either::Left((result, _)) => return Some(result),
            Either::Right((_, remaining)) => {
                fut = remaining;
                if is_download_cancelled(state, download_id) {
                    return None;
                }
            }
        }
    }
}

#[tauri::command]
fn cancel_update_download(app: AppHandle, id: u64) -> Result<(), String> {
    if let Some(state) = app.try_state::<UpdateDownloadState>() {
        state.cancel_id.store(id, Ordering::SeqCst);
        state.notify.notify_one();
    }
    Ok(())
}

/// 应用内更新：把 Release 的 APK 流式下载到应用缓存目录，带进度事件、取消与 SHA-256 校验。
/// 错误信息直接给用户看，因此文案保持可读中文。
/// 构造更新下载用的 HTTPS 客户端。
///
/// reqwest 0.13 的默认 `rustls` 后端会把证书校验交给 rustls-platform-verifier；
/// 该库在 Android 上必须在 Kotlin/JNI 侧先调用 init_with_env 初始化，否则首次校验证书时
/// `global()` 会直接 panic，导致 `download_update` 任务异常中止、前端升级弹窗永远转圈。
/// 这里显式传入带 Mozilla 根证书的 rustls 配置，全平台不依赖系统证书库与平台校验器。
fn build_update_client() -> Result<reqwest::Client, String> {
    let mut roots = rustls::RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = std::sync::Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let tls = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| format!("初始化 TLS 版本失败：{e}"))?
        .with_root_certificates(roots)
        .with_no_client_auth();
    reqwest::Client::builder()
        .user_agent("BaoJian-Updater/1.0")
        .tls_backend_preconfigured(tls)
        // 连接 15s、读取 45s 无数据即判定源卡死；总时长放宽到 15 分钟，避免慢速网络下大包被中途掐断
        .connect_timeout(std::time::Duration::from_secs(15))
        .read_timeout(std::time::Duration::from_secs(45))
        .timeout(std::time::Duration::from_secs(900))
        .build()
        .map_err(|e| format!("初始化下载失败：{e}"))
}

/// 应用内更新：把 Release 的 APK 流式下载到应用缓存目录，带进度事件、取消与 SHA-256 校验。
/// 错误信息直接给用户看，因此文案保持可读中文。
///
/// 命令本身只负责等待内部任务：即使下载任务内出现 panic 也会转成错误返回，
/// 不会再出现前端 invoke 永不返回、升级弹窗一直转圈的情况。
#[tauri::command]
async fn download_update(
    app: AppHandle,
    url: String,
    sha256: Option<String>,
    id: u64,
) -> Result<String, String> {
    let handle = tauri::async_runtime::spawn(download_update_inner(app, url, sha256, id));
    match handle.await {
        Ok(result) => result,
        Err(e) => Err(format!("下载任务异常终止，请重试（{e}）")),
    }
}

async fn download_update_inner(
    app: AppHandle,
    url: String,
    sha256: Option<String>,
    id: u64,
) -> Result<String, String> {
    use futures_util::StreamExt;
    use sha2::{Digest, Sha256};
    use std::io::Write;
    use std::time::Instant;

    if !url.starts_with("https://") {
        return Err("更新地址必须使用 HTTPS".into());
    }

    let state = app
        .state::<UpdateDownloadState>()
        .inner()
        .clone();
    if is_download_cancelled(&state, id) {
        return Err(UPDATE_CANCELLED.into());
    }

    let client = build_update_client()?;

    // OSS 自定义域名开启了防盗链白名单（仅允许官网来源），App 下载需模拟站内来源，
    // 否则 CDN 返回 403 denied by Referer ACL。GitHub 回退源忽略该请求头。
    let request = client
        .get(&url)
        .header(reqwest::header::REFERER, "https://zptheme.com/");
    let send_result = await_or_cancel(&state, id, request.send())
        .await
        .ok_or_else(|| UPDATE_CANCELLED.to_string())?;
    let resp = send_result.map_err(|e| format!("连接更新服务器失败：{e}"))?;
    if !resp.status().is_success() {
        return Err(format!("下载失败（HTTP {}）", resp.status().as_u16()));
    }

    let total = resp.content_length().unwrap_or(0);
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("updates");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // 每次下载用独立文件名，取消后马上重试也不会与旧任务写同一个文件冲突
    let file_name = format!("baojian-update-{id}.apk");
    let path = dir.join(&file_name);
    let mut file = fs::File::create(&path).map_err(|e| format!("创建安装包文件失败：{e}"))?;

    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();
    let mut stream = resp.bytes_stream();
    loop {
        let next = await_or_cancel(&state, id, stream.next()).await;
        let chunk = match next {
            None => {
                drop(file);
                let _ = fs::remove_file(&path);
                return Err(UPDATE_CANCELLED.into());
            }
            Some(None) => break,
            Some(Some(c)) => c,
        };
        let bytes = match chunk {
            Ok(b) => b,
            Err(e) => {
                drop(file);
                let _ = fs::remove_file(&path);
                return Err(format!("下载中断：{e}"));
            }
        };
        if let Err(e) = file.write_all(&bytes) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(e.to_string());
        }
        hasher.update(&bytes);
        downloaded += bytes.len() as u64;
        if last_emit.elapsed().as_millis() >= 120 {
            last_emit = Instant::now();
            let _ = app.emit(
                "update-progress",
                serde_json::json!({ "id": id, "downloaded": downloaded, "total": total }),
            );
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    let _ = app.emit(
        "update-progress",
        serde_json::json!({ "id": id, "downloaded": downloaded, "total": total }),
    );

    if let Some(expected) = sha256 {
        let expected = expected
            .trim()
            .trim_start_matches("sha256:")
            .to_lowercase();
        if !expected.is_empty() {
            let actual: String = hasher
                .finalize()
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if actual != expected {
                let _ = fs::remove_file(&path);
                return Err("安装包校验失败，请返回重试".into());
            }
        }
    }

    // 顺手清掉更早的更新缓存（不碰比本次更新的并发下载），避免缓存目录越积越大
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let older = name
                .strip_prefix("baojian-update-")
                .and_then(|s| s.strip_suffix(".apk"))
                .and_then(|s| s.parse::<u64>().ok())
                .map(|n| n < id)
                .unwrap_or(false);
            if older || name == "baojian-update.apk" {
                let _ = fs::remove_file(entry.path());
            }
        }
    }

    Ok(path.to_string_lossy().to_string())
}

/// 调起系统安装器：Android 走原生 ApkInstallerPlugin（FileProvider + 未知来源授权引导），
/// 桌面端直接交给系统打开安装包。
#[tauri::command]
fn install_update_apk(app: AppHandle, path: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app
            .try_state::<AndroidInstallerHandle>()
            .ok_or_else(|| "安装组件未就绪".to_string())?;
        match handle.0.run_mobile_plugin::<serde_json::Value>(
            "install",
            serde_json::json!({ "path": path }),
        ) {
            Ok(_) => Ok(()),
            Err(e) => {
                let msg = e.to_string();
                if msg.contains("permission_required") {
                    Err("permission_required".into())
                } else {
                    Err(msg)
                }
            }
        }
    }
    #[cfg(not(target_os = "android"))]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener()
            .open_path(path, None::<&str>)
            .map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "android")]
struct AndroidInstallerHandle(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
struct AndroidWeChatHandle(tauri::plugin::PluginHandle<tauri::Wry>);

/// Android 本地安装插件：只做命令转发，前端通过 install_update_apk 调用，避免暴露额外插件 ACL。
#[cfg(target_os = "android")]
fn apk_installer_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::<tauri::Wry>::new("apk-installer")
        .setup(|app, api| {
            let handle = api.register_android_plugin(
                "com.zptheme.uw_assistant",
                "ApkInstallerPlugin",
            )?;
            app.manage(AndroidInstallerHandle(handle));
            Ok(())
        })
        .build()
}

/// Android 微信直连分享插件：只做命令转发，前端通过 share_to_wechat / share_image_to_wechat 调用。
#[cfg(target_os = "android")]
fn wechat_share_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::<tauri::Wry>::new("wechat-share")
        .setup(|app, api| {
            let handle = api.register_android_plugin(
                "com.zptheme.uw_assistant",
                "WeChatSharePlugin",
            )?;
            app.manage(AndroidWeChatHandle(handle));
            Ok(())
        })
        .build()
}

/// 桌面端任务栏（通知区）常驻图标
///
/// 为什么需要它：窗口最小化/被别的窗口盖住时，代理人找不到应用就以为「没启动」；
/// 有托盘图标后一眼能看出程序在跑，点一下就能把窗口叫回来。
/// 菜单只给两件事：显示窗口、退出程序 —— 不做「关闭最小化到托盘」，
/// 因为本项目没有 single-instance 插件，窗口藏起来后用户再点快捷方式会起第二个实例，
/// 两个实例同时读写同一个 SQLite 文件风险太大。
#[cfg(not(mobile))]
fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let show = MenuItemBuilder::with_id("show", "显示窗口").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "退出程序").build(app)?;
    let menu = MenuBuilder::new(app).items(&[&show, &quit]).build()?;

    let mut tray = TrayIconBuilder::with_id("main-tray")
        .tooltip("智能核保系统")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => focus_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // 左键单击 = 把窗口叫回前台；右键交给菜单
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                focus_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }
    tray.build(app)?;
    Ok(())
}

/// 把主窗口叫回前台：先还原（最小化时）再置焦点
#[cfg(not(mobile))]
fn focus_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// 桌面端把 panic 写进临时目录的日志文件
///
/// 桌面应用没有控制台，Rust panic 的默认输出没人看得见 —— 上一版因为 opener 插件配置
/// 字段不被识别，启动时直接 panic 退出，表现就是「双击没反应、进程消失」。
/// 有了这个钩子，下次再启动失败至少有一份 `智能核保系统-启动错误.log` 可查。
#[cfg(not(mobile))]
fn install_panic_log() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let path = std::env::temp_dir().join("智能核保系统-启动错误.log");
        let _ = fs::write(
            &path,
            format!(
                "{}\n时间：{}\n",
                info,
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs().to_string())
                    .unwrap_or_default()
            ),
        );
        default_hook(info);
    }));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(not(mobile))]
    install_panic_log();

    let mut builder = tauri::Builder::default()
        .manage(UpdateDownloadState::default())
        .plugin(tauri_plugin_notification::init())
        // 原生剪贴板：WebView 里的 navigator.clipboard 在部分 Android/iOS 内核上不可用或被拒，
        // 走系统剪贴板才稳。前端 lib/clipboard.ts 优先尝试它，失败再退回 Web 两条链路。
        .plugin(tauri_plugin_clipboard_manager::init())
        // 原生「另存为」对话框：导出 CSV/Excel/PDF/PNG 时用它取保存路径
        .plugin(tauri_plugin_dialog::init())
        // 用系统浏览器打开外部链接（官网）：WebView 内的 <a target="_blank"> 在桌面端点了没反应
        .plugin(tauri_plugin_opener::init());

    #[cfg(target_os = "android")]
    {
        builder = builder
            .plugin(apk_installer_plugin())
            .plugin(wechat_share_plugin());
    }

    builder
        .invoke_handler(tauri::generate_handler![
            db_read,
            db_write,
            db_delete,
            db_path_str,
            db_named_read,
            db_named_write,
            db_named_delete,
            db_named_path,
            default_save_path,
            save_binary_file,
            save_share_cache_file,
            share_to_wechat,
            share_image_to_wechat,
            download_update,
            cancel_update_download,
            install_update_apk
        ])
        .setup(|_app| {
            // 托盘图标只做展示与拉回窗口，失败不影响主流程（不至于因为图标问题开不了应用）
            // 移动端没有托盘：用 _app 前缀避免 `unused variable` 警告，桌面端照常取 handle
            #[cfg(not(mobile))]
            if let Err(e) = setup_tray(_app.handle()) {
                eprintln!("托盘图标创建失败：{e}");
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
