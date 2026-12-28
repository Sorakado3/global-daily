import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 站点部署在 GitHub Pages 子路径：https://<user>.github.io/global-daily/
export default defineConfig({
  base: '/global-daily/',
  plugins: [react()],
  build: {
    target: 'es2018',
    outDir: 'dist',
    assetsInlineLimit: 4096,
    cssCodeSplit: false,
  },
});
