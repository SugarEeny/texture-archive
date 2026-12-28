import express from 'express';
import { createDb } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';

// テスト用の Express アプリを生成する（ポートは起動しない）
export function createTestApp(db: PrismaClient) {
  const app = express();
  app.use(express.json());
  app.use(errorHandler);
  return { app, db };
}

/**
 * テスト用 Prisma クライアント。
 *
 * 既定は共有 `test.db`。**`deleteMany` するテストは必ず専用 numbered DB を渡すこと**
 * （`createTestDb('test84.db')`）。`fileParallelism` が有効なので、共有 DB のまま
 * 消すと同時に走っている他ファイルの行まで巻き添えにし、散発的な失敗になる。
 * 専用 DB は `.claude/rules/testing.md` の手順で作る（db push 直後はマスタが空なので、
 * FK が要求する contentType 等は各テストで upsert する）。
 */
export function createTestDb(dbFileName = 'test.db'): PrismaClient {
  const testDbPath = path.resolve(__dirname, '../../prisma', dbFileName);
  return createDb(`file:${testDbPath}`);
}
