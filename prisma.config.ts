import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Prisma 7 は file: 相対パスを CWD 基準で解決するが、アプリ（src/config/appConfig.ts）と
// 旧 Prisma 5/6 は prisma/ スキーマディレクトリ基準で解決する。Studio / CLI とサーバーが
// 同一 DB ファイルを共有するよう、絶対パスへ正規化する。
const raw = (process.env.DATABASE_URL ?? 'file:./dev.db').replace(/^file:/, '');
const abs = path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), 'prisma', raw);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts'
  },
  datasource: { url: `file:${abs}` }
});
