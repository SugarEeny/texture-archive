import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { aboutPlugin } from './scripts/licenses/aboutPlugin';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), aboutPlugin({ root: import.meta.dirname })],
  // ルート配信前提の絶対パス。相対（'./'）にすると index.html のアセット参照が
  // **開いている URL の階層に対して**解決されるため、/dashboard/default のような
  // 入れ子ルートを直接開くと /dashboard/assets/... を要求してしまう。
  // そこは SPA フォールバックが index.html を返すので「モジュールのはずが text/html」
  // となり画面が真っ白になる。createBrowserRouter で入れ子ルートを使う以上、
  // 相対 base は原理的に成立しない
  base: '/',
  define: {
    // Node.js グローバルのポリフィル。旧 music-metadata-browser のために入れたもので、
    // 他の依存が使うかは未確認
    global: 'globalThis'
  },
  optimizeDeps: {
    include: ['buffer', 'events', 'process']
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src')
    }
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true
  },
  server: {
    watch: {
      ignored: ['**/data/**', '**/*.db', '**/*.db-wal', '**/*.db-shm', '**/*.db-journal']
    },
    proxy: {
      '/api': {
        target: 'http://localhost:7842',
        changeOrigin: true
      }
    }
  }
});
