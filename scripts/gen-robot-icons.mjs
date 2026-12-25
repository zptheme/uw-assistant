// 生成「保鉴」小保机器人应用图标：Android 普通/圆形/自适应前景/背景/单色图标、启动页 Logo、桌面与网页图标。
// 用法：node scripts/gen-robot-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'file:///C:/Users/pople/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.workbuddy', 'tmp-icons');

const BG = `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#4E63FF"/><stop offset=".52" stop-color="#6D5BF7"/><stop offset="1" stop-color="#A45BFF"/>
  </linearGradient>`;
const HEAD = `
  <linearGradient id="head" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F0ECFF"/>
  </linearGradient>`;
const PULSE = `
  <linearGradient id="pulse" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#4058FF"/><stop offset="1" stop-color="#8B5CF6"/>
  </linearGradient>`;

/** 小保机器人（120×120 坐标，与 BrandMark 同一套路径） */
function robotArt({ shadow = true } = {}) {
  return `
    ${shadow ? '<ellipse cx="60" cy="101" rx="35" ry="8" fill="#2B1E70" opacity=".16"/>' : ''}
    <path d="M60 13.5l3.3 4.4 5.2-.9-1.2 5.1 4.1 3.2-4.1 3.2 1.2 5.1-5.2-.9-3.3 4.4-3.3-4.4-5.2.9 1.2-5.1-4.1-3.2 4.1-3.2-1.2-5.1 5.2.9L60 13.5Z" fill="#FFD66B"/>
    <circle cx="19" cy="73" r="6" fill="#FFFFFF" opacity=".9"/>
    <circle cx="101" cy="73" r="6" fill="#FFFFFF" opacity=".9"/>
    ${shadow ? '<rect x="22" y="44.5" width="76" height="60" rx="27" fill="#2B1E70" opacity=".22"/>' : ''}
    <rect x="22" y="42" width="76" height="60" rx="27" fill="url(#head)"/>
    <rect x="33" y="56" width="54" height="24" rx="12" fill="#24234D"/>
    <circle cx="48.5" cy="68" r="5.8" fill="#7FE3F7"/>
    <circle cx="71.5" cy="68" r="5.8" fill="#7FE3F7"/>
    <circle cx="50.4" cy="66.2" r="1.9" fill="#FFFFFF"/>
    <circle cx="73.4" cy="66.2" r="1.9" fill="#FFFFFF"/>
    <circle cx="48.5" cy="68" r="2.1" fill="#191936"/>
    <circle cx="71.5" cy="68" r="2.1" fill="#191936"/>
    <path d="M50.5 85.5c3 3.2 16 3.2 19 0" fill="none" stroke="url(#pulse)" stroke-width="2.9" stroke-linecap="round"/>
    <circle cx="35.5" cy="82.5" r="3.2" fill="#FFB7D2" opacity=".95"/>
    <circle cx="84.5" cy="82.5" r="3.2" fill="#FFB7D2" opacity=".95"/>`;
}

/** 圆角方形主标（桌面 / 网页 / 旧版 Android 启动图标） */
function iconSvg(size, { round = false } = {}) {
  const clip = round
    ? '<clipPath id="clip"><circle cx="60" cy="60" r="56"/></clipPath>'
    : '<clipPath id="clip"><rect x="4" y="4" width="112" height="112" rx="28"/></clipPath>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}">
  <defs>${BG}${HEAD}${PULSE}${clip}</defs>
  <g clip-path="url(#clip)">
    <rect width="120" height="120" fill="url(#bg)"/>
    <circle cx="34" cy="28" r="42" fill="#FFFFFF" opacity=".15"/>
    <circle cx="100" cy="100" r="42" fill="#FF8CCB" opacity=".2"/>
    ${robotArt()}
  </g>
</svg>`;
}

/** 自适应图标背景（满幅 108×108 渐变） */
function adaptiveBackgroundSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="${size}" height="${size}">
  <defs>${BG}</defs>
  <rect width="108" height="108" fill="url(#bg)"/>
  <circle cx="18" cy="14" r="50" fill="#FFFFFF" opacity=".14"/>
  <circle cx="98" cy="100" r="54" fill="#FF8CCB" opacity=".18"/>
</svg>`;
}

/** 自适应图标前景（透明底，机器人在 66/108 安全区内） */
function adaptiveForegroundSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="${size}" height="${size}">
  <defs>${HEAD}${PULSE}</defs>
  <g transform="translate(54 54) scale(.68) translate(-60 -60)">
    ${robotArt({ shadow: false })}
    <rect x="22" y="45.5" width="76" height="60" rx="27" fill="#2B1E70" opacity=".2"/>
  </g>
</svg>`;
}

/** Android 13 单色图标：白色机器人剪影，面罩和微笑镂空 */
function monochromeSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="${size}" height="${size}">
  <defs>
    <mask id="m">
      <rect width="108" height="108" fill="#000000"/>
      <g transform="translate(54 54) scale(.68) translate(-60 -60)">
        <path d="M60 13.5l3.3 4.4 5.2-.9-1.2 5.1 4.1 3.2-4.1 3.2 1.2 5.1-5.2-.9-3.3 4.4-3.3-4.4-5.2.9 1.2-5.1-4.1-3.2 4.1-3.2-1.2-5.1 5.2.9L60 13.5Z" fill="#FFFFFF"/>
        <circle cx="19" cy="73" r="6" fill="#FFFFFF"/>
        <circle cx="101" cy="73" r="6" fill="#FFFFFF"/>
        <rect x="22" y="42" width="76" height="60" rx="27" fill="#FFFFFF"/>
        <rect x="33" y="56" width="54" height="24" rx="12" fill="#000000"/>
        <circle cx="48.5" cy="68" r="5.8" fill="#FFFFFF"/>
        <circle cx="71.5" cy="68" r="5.8" fill="#FFFFFF"/>
        <path d="M50.5 85.5c3 3.2 16 3.2 19 0" fill="none" stroke="#000000" stroke-width="3.2" stroke-linecap="round"/>
      </g>
    </mask>
  </defs>
  <rect width="108" height="108" fill="#FFFFFF" mask="url(#m)"/>
</svg>`;
}

const ANDROID_DENSITIES = [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
];

const DESKTOP = [
  ['public/icon.png', 512],
  ['src-tauri/icons/32x32.png', 32],
  ['src-tauri/icons/64x64.png', 64],
  ['src-tauri/icons/128x128.png', 128],
  ['src-tauri/icons/128x128@2x.png', 256],
  ['src-tauri/icons/icon.png', 512],
  ['src-tauri/icons/Square30x30Logo.png', 30],
  ['src-tauri/icons/Square44x44Logo.png', 44],
  ['src-tauri/icons/Square71x71Logo.png', 71],
  ['src-tauri/icons/Square89x89Logo.png', 89],
  ['src-tauri/icons/Square107x107Logo.png', 107],
  ['src-tauri/icons/Square142x142Logo.png', 142],
  ['src-tauri/icons/Square150x150Logo.png', 150],
  ['src-tauri/icons/Square284x284Logo.png', 284],
  ['src-tauri/icons/Square310x310Logo.png', 310],
  ['src-tauri/icons/StoreLogo.png', 50],
];

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function shot(svg, size, outPath) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent;overflow:hidden"><style>svg{display:block}</style>${svg}</body></html>`,
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log('✓', path.relative(ROOT, outPath), size);
}

/** 把多个尺寸的 PNG 封装成 Windows ICO（PNG 压缩条目，Vista+ 与 Tauri 均支持） */
function writeIco(entries, outPath) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  const blobs = [];
  entries.forEach(([size, file], i) => {
    const png = fs.readFileSync(file);
    const base = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, base);
    dir.writeUInt8(size >= 256 ? 0 : size, base + 1);
    dir.writeUInt8(0, base + 2);
    dir.writeUInt8(0, base + 3);
    dir.writeUInt16LE(1, base + 4);
    dir.writeUInt16LE(32, base + 6);
    dir.writeUInt32LE(png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += png.length;
    blobs.push(png);
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([header, dir, ...blobs]));
  console.log('✓', path.relative(ROOT, outPath), entries.map((e) => e[0]).join('/'));
}

fs.mkdirSync(TMP, { recursive: true });

// 1) 桌面 / Web 图标
for (const [rel, size] of DESKTOP) {
  await shot(iconSvg(size), size, path.join(ROOT, rel));
}

// 2) 多尺寸 ICO（Tauri 与网页 favicon 共用）
const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoEntries = [];
for (const s of icoSizes) {
  const file = path.join(TMP, `ico-${s}.png`);
  await shot(iconSvg(s), s, file);
  icoEntries.push([s, file]);
}
writeIco(icoEntries, path.join(ROOT, 'src-tauri', 'icons', 'icon.ico'));
fs.copyFileSync(path.join(ROOT, 'src-tauri', 'icons', 'icon.ico'), path.join(ROOT, 'public', 'favicon.ico'));

// 3) Android 图标（gen 目录 + icons/android 镜像）
for (const [dpi, scale] of ANDROID_DENSITIES) {
  const legacy = Math.round(48 * scale);
  const adaptive = Math.round(108 * scale);
  const dirs = [
    path.join(ROOT, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res', `mipmap-${dpi}`),
    path.join(ROOT, 'src-tauri', 'icons', 'android', `mipmap-${dpi}`),
  ];
  for (const dir of dirs) {
    await shot(iconSvg(legacy), legacy, path.join(dir, 'ic_launcher.png'));
    await shot(iconSvg(legacy, { round: true }), legacy, path.join(dir, 'ic_launcher_round.png'));
    await shot(adaptiveBackgroundSvg(adaptive), adaptive, path.join(dir, 'ic_launcher_background.png'));
    await shot(adaptiveForegroundSvg(adaptive), adaptive, path.join(dir, 'ic_launcher_foreground.png'));
    await shot(monochromeSvg(adaptive), adaptive, path.join(dir, 'ic_launcher_monochrome.png'));
  }
}

// 4) Android 冷启动 Logo（512×512，放在 132dp 图层里）
await shot(iconSvg(512), 512, path.join(ROOT, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res', 'drawable-nodpi', 'splash_logo.png'));

await browser.close();
console.log('done');