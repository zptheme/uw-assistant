# 保鉴 · 智能核保

面向保险从业者的移动端核保辅助工具，帮助快速查询疾病核保口径、整理核保案例、生成展业沟通与告知清单。

## 主要功能

- **核保评估**：按疾病与体况匹配核保结论（标体、加费、除外、延期、拒保等）并给出依据与复查建议
- **知识库**：常见疾病核保口径速查
- **案例库**：核保案例记录、检索与参考
- **问小保**：核保问答助手（支持自定义模型配置）
- **提醒 / 历史 / 指南 / 官网 / 设置**
- **应用内更新**：Android 端从 GitHub Releases 检查版本、下载 APK 并调起系统安装

## 技术栈

- 前端：React + TypeScript + Vite + Tailwind CSS
- 跨端壳层：Tauri 2（Android / Windows）
- 本地存储：SQLite / IndexedDB 持久化

## 本地开发

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

Android 打包（需配置 JDK、Android SDK/NDK、Rust 工具链）：

```bash
npx tauri android build --apk --target aarch64
```

## 应用内更新配置

更新源使用公开 GitHub 仓库的 Releases：

```bash
# .env.local
VITE_GITHUB_REPO=zptheme/uw-assistant
```

发布新版本时：

1. 同步更新 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src/lib/brand.ts` 中的版本号
2. 构建并签名 Android APK
3. 在 GitHub Releases 创建新版本（设为 Latest），上传 `.apk` 附件，正文填写更新说明

## 说明

核保结论与建议仅供从业辅助参考，最终以保险公司正式核保结果为准。

##访问网站
zptheme.com
