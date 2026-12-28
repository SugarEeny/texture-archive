// @vitest-environment node
/**
 * 採録の書き込みが SSE の合図（serverEventSignal）に結びつく結合テスト。
 * signal ミドルウェアと本物の inbox ルーターを組み、成功した書き込みだけが publish されることを固定する。
 * collectedMetadata / platform を deleteMany するため専用 numbered DB（test211）を使う。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { createServerEventSignal } from '../middleware/serverEventSignal';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

const db = createTestDb('test211.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-sse-'));
const PLATFORM = 'SSE テスト用プラットフォーム';

const publish = vi.fn<(name: 'inbox') => void>();

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(stubAuth());
// 本番と同じ並び（/api に signal → ルーター）
app.use('/api', createServerEventSignal({ publish }));
app.use('/api', createInboxRouter(db, dataDir));
app.use(errorHandler);

const validBody = (over: Record<string, unknown> = {}) => ({
  platform: PLATFORM,
  externalId: 'SSE-1',
  url: 'https://example.com/work/SSE-1',
  moduleVersion: 1,
  collectedAt: '2026-10-12T01:02:03.000Z',
  missing: [],
  payload: { title: '採録した作品', creators: [], tagNames: [] },
  ...over
});

beforeEach(async () => {
  publish.mockClear();
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  await db.platform.create({ data: { name: PLATFORM } });
});

afterAll(async () => {
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('inbox の書き込みと SSE の合図', () => {
  it('POST /inbox/collected が成功したら inbox を 1 回 publish する', async () => {
    const res = await request(app).post('/api/inbox/collected').send(validBody());

    expect(res.status).toBeLessThan(300);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('inbox', null);
  });

  it('400 で弾かれた POST /inbox/collected は publish しない', async () => {
    const res = await request(app)
      .post('/api/inbox/collected')
      .send(validBody({ unknownKey: 1 }));

    expect(res.status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });

  it('GET /inbox/counts は publish しない', async () => {
    const res = await request(app).get('/api/inbox/counts');

    expect(res.status).toBe(200);
    expect(publish).not.toHaveBeenCalled();
  });

  it('POST /inbox/owned-elsewhere（照会。何も書かない）は成功しても publish しない', async () => {
    const res = await request(app)
      .post('/api/inbox/owned-elsewhere')
      .send({ works: [{ platform: PLATFORM, externalId: 'q', title: '題名' }] });

    expect(res.status).toBe(200);
    expect(publish).not.toHaveBeenCalled();
  });

  it('POST /inbox/apply/plan（何も書かない）は成功しても publish しない', async () => {
    const res = await request(app)
      .post('/api/inbox/apply/plan')
      .send({
        filter: {},
        options: {
          overwrite: false,
          fields: Object.fromEntries(
            [
              'title',
              'publisher',
              'series',
              'volNumber',
              'releaseDate',
              'url',
              'contentType',
              'maturityRating',
              'tags',
              'creators',
              'price',
              'description',
              'thumbnail'
            ].map((k) => [k, true])
          )
        }
      });

    expect(res.status).toBe(200);
    expect(publish).not.toHaveBeenCalled();
  });
});
