// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createExportRouter } from './export';
import { errorHandler } from '../middleware/errorHandler';
import type { Request, Response, NextFunction } from 'express';

// VACUUM INTO で DB 全体を読むため、他テストの書き込みと衝突しない専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test50.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let currentUser: { id: string; username: string; role: string } | null = null;

// createTestApp は errorHandler を routes より先に登録する作りのため使えない（users.test.ts と同じ）
const app = express();
app.use((req: Request, _res: Response, next: NextFunction) => {
  if (currentUser) req.user = currentUser;
  next();
});
app.use('/api', (req, res, next) => createExportRouter(db, dataDir)(req, res, next));
// requireAdmin が '/export' 配下だけにスコープされていることを確認するためのダミー
app.get('/api/other', (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

const SETTINGS_BODY = JSON.stringify({ version: 99, marker: 'エクスポート検証' }, null, 2);

/** os.tmpdir() に残っているエクスポート用一時ディレクトリを数える */
async function countLeakedTmpDirs(): Promise<number> {
  const entries = await fs.readdir(os.tmpdir());
  return entries.filter((n) => n.startsWith('ta-export-')).length;
}

beforeAll(async () => {
  // 実 DB に行が無いと「中身が空でも通ってしまう」ため、最低1行は入れておく
  await db.platform.upsert({
    where: { name: 'エクスポート検証' },
    update: {},
    create: { name: 'エクスポート検証', type: 'purchase' }
  });
});

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-export-datadir-'));
  await fs.writeFile(path.join(dataDir, 'settings.json'), SETTINGS_BODY, 'utf8');
  currentUser = { id: 'admin-1', username: 'root', role: 'admin' };
});

afterEach(async () => {
  currentUser = null;
  await fs.rm(dataDir, { recursive: true, force: true });
});

describe('GET /api/export/:kind', () => {
  it('db は開ける SQLite ファイルを返す', async () => {
    const res = await request(app).get('/api/export/db').responseType('blob');

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(
      /attachment; filename="ta-backup-\d{8}-\d{6}\.db"/
    );

    // 受け取ったバイト列をそのまま開いて、壊れていないことと中身が入っていることを確かめる
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-export-verify-'));
    const file = path.join(dir, 'downloaded.db');
    await fs.writeFile(file, res.body as Buffer);
    const restored = createDb(`file:${file}`);
    try {
      const check =
        await restored.$queryRawUnsafe<Record<string, unknown>[]>('PRAGMA integrity_check');
      expect(Object.values(check[0])[0]).toBe('ok');
      const platform = await restored.platform.findUnique({
        where: { name: 'エクスポート検証' }
      });
      expect(platform).not.toBeNull();
    } finally {
      await restored.$disconnect();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('settings は settings.json の中身をそのまま返し、元ファイルを消さない', async () => {
    const res = await request(app).get('/api/export/settings').responseType('blob');

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(
      /attachment; filename="ta-settings-\d{8}-\d{6}\.json"/
    );
    expect((res.body as Buffer).toString('utf8')).toBe(SETTINGS_BODY);
    // 配信後の後始末が実ファイルを巻き込まないこと（produce が tmpDir 配下を返す不変条件）
    expect(await fs.readFile(path.join(dataDir, 'settings.json'), 'utf8')).toBe(SETTINGS_BODY);
  });

  it('応答後に一時ディレクトリを残さない', async () => {
    const before = await countLeakedTmpDirs();

    await request(app).get('/api/export/db').responseType('blob');

    // 削除は res の 'close' 契機で走るため、レスポンス受信より僅かに遅れ得る。
    // 固定 sleep ではなく収束を待つ（待っても消えないなら本当に漏れている）
    for (let i = 0; i < 50 && (await countLeakedTmpDirs()) > before; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(await countLeakedTmpDirs()).toBe(before);
  });

  it('不明な種別は 404', async () => {
    const res = await request(app).get('/api/export/unknown');
    expect(res.status).toBe(404);
  });

  it('admin 以外は 403、未認証は 401', async () => {
    currentUser = { id: 'user-1', username: 'viewer', role: 'user' };
    expect((await request(app).get('/api/export/db')).status).toBe(403);

    currentUser = null;
    expect((await request(app).get('/api/export/db')).status).toBe(401);
  });

  it('requireAdmin は /export 配下だけにスコープされている', async () => {
    currentUser = { id: 'user-1', username: 'viewer', role: 'user' };
    const res = await request(app).get('/api/other');
    expect(res.status).toBe(200);
  });
});
