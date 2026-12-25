// 品牌常量：官网 / 产品名 / 工作室名，安装器、首启引导、页脚与设置页共用同一处。
// 命名口径（2026-11-17 定）：正式短名「保鉴」+ 固定副标「智能核保」；对外传播用吉祥物名「核保问问」。
// 改名不动数据：applicationId 与数据库文件名都不动，覆盖安装老版本不丢案例与评估记录。
// EXPORTS: BRAND_NAME, BRAND_TAGLINE, BRAND_FULL, STUDIO_NAME, OFFICIAL_SITE, APP_VERSION, GITHUB_REPO, OSS_APK_BASE

/** 桌面图标与顶栏显示名：两个字，任何启动器都不会被截断 */
export const BRAND_NAME = '保鉴';

/** 固定副标：只在有第二行的位置出现（渐变头 / 加载页 / 关于页），不参与图标名 */
export const BRAND_TAGLINE = '智能核保';

/** 需要一行的场合（窗口标题、网页 title、导出文件名前缀） */
export const BRAND_FULL = `${BRAND_NAME} · ${BRAND_TAGLINE}`;

export const STUDIO_NAME = '子佩工作室';

/** 官网：安装器「添加/删除程序」帮助链接、首启引导、页脚与设置页共用同一处 */
export const OFFICIAL_SITE = 'https://zptheme.com';

/** 页脚展示用版本号：与 package.json / tauri.conf.json 的 version 同步维护 */
export const APP_VERSION = '0.5.10';

/**
 * GitHub 仓库（owner/repo）：APP 内检查更新读取该仓库的 Latest Release。
 * 可通过 VITE_GITHUB_REPO 覆盖；默认指向当前公开发布仓库。
 */
export const GITHUB_REPO = (import.meta.env.VITE_GITHUB_REPO ?? 'zptheme/uw-assistant').trim();

/**
 * 阿里云 OSS + CDN 自定义域名目录：版本检查仍走 GitHub Latest Release，APK 优先从该目录下载。
 * 约定文件名为 baojian-<版本号>-arm64.apk；可通过 VITE_OSS_APK_BASE 覆盖。
 * 该域名开启了防盗链白名单（仅官网来源），下载时需附带 Referer，见 src-tauri/src/lib.rs。
 */
export const OSS_APK_BASE = (import.meta.env.VITE_OSS_APK_BASE ?? 'https://oss.zptheme.com/app').replace(/\/+$/, '');
