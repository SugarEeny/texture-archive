import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import os from 'os';
import { VR_CONCURRENCY, isVirtualDesktopStreaming } from './prisma/seedFiles/virtualDesktop.mts';

const cpuCount = os.cpus().length;
// VITEST_MAX_WORKERS 環境変数で上書き可能（最優先）。Virtual Desktop で映している間は
// VR_CONCURRENCY 本（prisma/seedFiles/virtualDesktop.mts。判定と根拠もそこ）、
// それ以外は CPU 数 − 2（残り 2 コアは開発サーバ・ブラウザ用）。
// M5 Pro（18 コア）の全件: 16 本 91 秒（最速。18 本は 97 秒で逆に遅い。2026-11-22）
const maxWorkers =
  Number(process.env.VITEST_MAX_WORKERS) ||
  (isVirtualDesktopStreaming() ? VR_CONCURRENCY : Math.max(1, cpuCount - 2));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src')
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: [
      'src/**/*.{test,spec}.{ts,tsx}',
      'server/**/*.{test,spec}.ts',
      'prisma/**/*.{test,spec}.ts',
      'scripts/**/*.{test,spec}.ts'
    ],
    exclude: ['node_modules', 'dist'],
    pool: 'forks',
    maxWorkers,
    fileParallelism: !process.env.VITEST_NO_PARALLEL,
    // check:quick（--changed）は import をたどって関係するテストを選ぶ。import されずに
    // 全テストへ効くもの（スキーマ・setup 一式）が変わったら全件に倒す
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      '**/prisma/schema.prisma',
      '**/src/test/**'
    ]
  }
});
