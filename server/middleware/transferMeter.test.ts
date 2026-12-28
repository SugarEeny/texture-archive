// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import {
  createTransferMeter,
  flushTransferMeter,
  resetTransferMeterForTest,
  SYSTEM_USER_ID
} from './transferMeter';
import { ensureTestUser, TEST_USER_ID } from '../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../prisma/test62.db');
const db = createDb(`file:${testDbPath}`);

/**
 * 本番と同じ順序で組む: transferMeter は requireAuth より**前**に置くので、
 * 入場時点では req.user が未確定になる（userId は finish 時に読む必要がある）
 */
function buildApp(opts: { withAuth?: boolean } = {}): express.Express {
  const app = express();
  app.use('/api', createTransferMeter(db));
  if (opts.withAuth) {
    app.use('/api', (req, _res, next) => {
      req.user = { id: TEST_USER_ID, username: 'fixture', role: 'user' };
      next();
    });
  }
  app.use('/api', express.json());
  app.get('/api/contents/:id/page/:n', (_req, res) => {
    res.type('image/webp').send(Buffer.alloc(4096, 1));
  });
  app.get('/api/contents/:id/video/file', (_req, res) => {
    res.type('video/mp4').send(Buffer.alloc(16384, 2));
  });
  app.get('/api/tags', (_req, res) => {
    res.json({ ok: true });
  });
  app.post('/api/upload-plain', (req, res) => {
    req.resume();
    req.on('end', () => res.status(204).end());
  });
  return app;
}

const clean = async () => {
  await db.transferHourly.deleteMany();
};

beforeEach(async () => {
  resetTransferMeterForTest();
  await clean();
  await ensureTestUser(db);
});
afterEach(async () => {
  resetTransferMeterForTest();
  await clean();
});
afterAll(async () => {
  await db.$disconnect();
});

describe('createTransferMeter', () => {
  it('レスポンスの送信バイトをカテゴリ別に記録する', async () => {
    const app = buildApp();
    await request(app).get('/api/contents/1/page/1').expect(200);
    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].category).toBe('page');
    expect(rows[0].direction).toBe('down');
    // ヘッダも含むので本文 4096 バイトより大きくなる
    expect(Number(rows[0].bytes)).toBeGreaterThan(4096);
    expect(rows[0].requests).toBe(1);
  });

  it('カテゴリごとに別の行になる', async () => {
    const app = buildApp();
    await request(app).get('/api/contents/1/page/1').expect(200);
    await request(app).get('/api/contents/1/video/file').expect(200);
    await request(app).get('/api/tags').expect(200);
    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany({ orderBy: { category: 'asc' } });
    expect(rows.map((r) => r.category)).toEqual(['api', 'page', 'video']);
    const video = rows.find((r) => r.category === 'video');
    const page = rows.find((r) => r.category === 'page');
    expect(Number(video?.bytes)).toBeGreaterThan(Number(page?.bytes));
  });

  it('同じ時間・カテゴリのリクエストは1行に集約する', async () => {
    const app = buildApp();
    await request(app).get('/api/contents/1/page/1').expect(200);
    await request(app).get('/api/contents/1/page/2').expect(200);
    await request(app).get('/api/contents/2/page/9').expect(200);
    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].requests).toBe(3);
  });

  it('flush をまたいでも同じ行へ加算する（再起動しても継続できる）', async () => {
    const app = buildApp();
    await request(app).get('/api/contents/1/page/1').expect(200);
    await flushTransferMeter(db);
    const first = await db.transferHourly.findFirstOrThrow();

    await request(app).get('/api/contents/1/page/1').expect(200);
    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].requests).toBe(2);
    expect(Number(rows[0].bytes)).toBeGreaterThan(Number(first.bytes));
  });

  it('認証が後段にあっても userId を取りこぼさない', async () => {
    // 入場時に req.user を読むと、認証済みのリクエストまで全部システム行に落ちて
    // scope=me が常に空になる
    const app = buildApp({ withAuth: true });
    await request(app).get('/api/contents/1/page/1').expect(200);
    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany();
    expect(rows[0].userId).toBe(TEST_USER_ID);
  });

  it('未認証のリクエストはセンチネルユーザーで記録する', async () => {
    // userId を nullable にすると SQLite の UNIQUE が効かず flush ごとに重複行が積む
    const app = buildApp();
    await request(app).get('/api/tags').expect(200);
    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany();
    expect(rows[0].userId).toBe(SYSTEM_USER_ID);
  });

  it('アップロードは up 方向として記録する', async () => {
    const app = buildApp();
    await request(app).post('/api/upload-plain').send(Buffer.alloc(8192, 3)).expect(204);
    await flushTransferMeter(db);

    const up = await db.transferHourly.findFirst({ where: { direction: 'up' } });
    expect(up).not.toBeNull();
    expect(up?.category).toBe('upload');
    // up は Content-Length を採る（ミドルウェア到達時に Node がボディを読み終えていることがあり、
    // ソケットの差分では 0 になる）。ヘッダ分を含まないので本文と同じ値になる
    expect(Number(up?.bytes)).toBe(8192);
  });

  it('毎正時に丸めたバケットで保存する', async () => {
    const app = buildApp();
    await request(app).get('/api/tags').expect(200);
    await flushTransferMeter(db);

    const row = await db.transferHourly.findFirstOrThrow();
    expect(row.hourStart.getTime() % 3_600_000).toBe(0);
    // 日ではなく時間で持つのは、日境界（設定変更可能）を書き込み時に確定させないため
    expect(Date.now() - row.hourStart.getTime()).toBeLessThan(3_600_000);
  });

  it('flush 対象が無ければ DB を触らない', async () => {
    await flushTransferMeter(db);
    expect(await db.transferHourly.count()).toBe(0);
  });

  it('flush 済みの分を二重計上しない', async () => {
    const app = buildApp();
    await request(app).get('/api/tags').expect(200);
    await flushTransferMeter(db);
    const after = await db.transferHourly.findFirstOrThrow();

    await flushTransferMeter(db);

    const rows = await db.transferHourly.findMany();
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].bytes)).toBe(Number(after.bytes));
    expect(rows[0].requests).toBe(1);
  });
});
