import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Electron 桌面版专用构建：
// - base 用相对路径 './'，产物 index.html 与 assets 平铺在 dist-electron/，file:// 可直接加载
// - 不跑妙搭 CDN 拆分插件；BrowserRouter 在 file:// 下由 index.tsx 自动切 HashRouter
function copyPublicPlugin(): Plugin {
  return {
    name: 'copy-public-to-dist-electron',
    closeBundle() {
      const src = path.resolve(__dirname, 'public');
      const dest = path.resolve(__dirname, 'dist-electron');
      if (!fs.existsSync(src)) return;
      const copyDir = (from: string, to: string) => {
        fs.mkdirSync(to, { recursive: true });
        for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
          const s = path.join(from, entry.name);
          const d = path.join(to, entry.name);
          if (entry.isDirectory()) copyDir(s, d);
          else fs.copyFileSync(s, d);
        }
      };
      copyDir(src, dest);
      console.log('[copy-public] public/* -> dist-electron/');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), copyPublicPlugin()],
  define: {
    'import.meta.env.VITE_DESKTOP': JSON.stringify(true),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist-electron',
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
