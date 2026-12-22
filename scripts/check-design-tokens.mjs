// 设计 token 守门：禁止在 className 里直写 Tailwind 色板，必须走语义 token / chart token
// 用法: node scripts/check-design-tokens.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const PALETTE = 'red|blue|green|amber|orange|emerald|slate|gray|zinc|purple|pink|indigo|cyan|teal|rose|sky|violet|lime|fuchsia';
const CLASS_RE = new RegExp(`\\b(text|bg|border|ring|fill|stroke|from|via|to)-(${PALETTE})-\\d{2,3}\\b`, 'g');
// 图表 fill/stroke 属性里的 hex（导出海报 / 打印样式里的固定品牌色除外）
const HEX_RE = /#[0-9a-fA-F]{6}/g;
const HEX_ALLOW = new Set(['#0b3b8f', '#1456c9', '#d4af37', '#f0f4ff', '#f7faff', '#ffffff']);

const problems = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(p); continue; }
    if (!entry.name.endsWith('.tsx')) continue;
    const rel = path.relative(ROOT, p).split(path.sep).join('/');
    if (rel.startsWith('components/ui/')) continue; // shadcn 上游组件不纳入
    fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      const cls = line.match(CLASS_RE);
      if (cls) cls.forEach((c) => problems.push(`${rel}:${i + 1}  ${c}`));
      const hex = line.match(HEX_RE);
      if (hex) hex.filter((h) => !HEX_ALLOW.has(h.toLowerCase())).forEach((h) => problems.push(`${rel}:${i + 1}  ${h}`));
    });
  }
}
walk(ROOT);

if (problems.length === 0) {
  console.log('design tokens: OK（无硬编码色板）');
  process.exit(0);
}
console.error(`design tokens: 发现 ${problems.length} 处硬编码色板，请改用语义 token（success/warning/info/destructive）或分类色 chart-1..8\n`);
problems.slice(0, 40).forEach((p) => console.error('  ' + p));
if (problems.length > 40) console.error(`  ... 还有 ${problems.length - 40} 处`);
process.exit(1);
