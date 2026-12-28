// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createPublishersRouter } from './publishers';
import { stubAuth } from '../test/stubAuth';

// content を作成・削除するため専用 numbered DB を使う（.claude/rules/testing.md）
const testDbPath = path.resolve(__dirname, '../../prisma/test34.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app!: express.Express;

beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'publisher_overview_test_'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createPublishersRouter(db, tmpDataDir));

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
});

afterAll(async () => {
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

const TEST_PREFIX = '__publisher_overview_test__';

async function cleanup() {
  await db.contentPurchase.deleteMany({});
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  await db.publisher.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/publishers/overview', () => {
  it('作品が0件のパブリッシャーは一覧に含めない', async () => {
    await db.publisher.create({ data: { name: `${TEST_PREFIX}zero` } });
    const res = await request(app).get('/api/publishers/overview');
    expect(res.status).toBe(200);
    const item = res.body.find((p: { name: string }) => p.name === `${TEST_PREFIX}zero`);
    expect(item).toBeUndefined();
  });

  it('contentPurchase 経由の作品数を contentCount として返す', async () => {
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}p1` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c1`, contentTypeId: 'manga' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const res = await request(app).get('/api/publishers/overview');
    const item = res.body.find((p: { id: number }) => p.id === publisher.id);
    expect(item).toBeDefined();
    expect(item.contentCount).toBe(1);
  });

  it('nameReading を返す（無ければ null）', async () => {
    const withReading = await db.publisher.create({
      data: { name: `${TEST_PREFIX}r1`, nameReading: 'ヨミ' }
    });
    const bare = await db.publisher.create({ data: { name: `${TEST_PREFIX}r2` } });
    for (const p of [withReading, bare]) {
      const content = await db.content.create({
        data: { title: `${TEST_PREFIX}rc${p.id}`, contentTypeId: 'manga' }
      });
      await db.contentPurchase.create({ data: { contentId: content.id, publisherId: p.id } });
    }

    const res = await request(app).get('/api/publishers/overview');
    const find = (id: number) => res.body.find((p: { id: number }) => p.id === id);
    expect(find(withReading.id).nameReading).toBe('ヨミ');
    expect(find(bare.id).nameReading).toBeNull();
  });

  it('thumbnails に maturityRatingId を含める', async () => {
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}maturity` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c4`, contentTypeId: 'manga', maturityRatingId: 'r18' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const res = await request(app).get('/api/publishers/overview');
    const item = res.body.find((p: { id: number }) => p.id === publisher.id);
    expect(item.thumbnails[0].maturityRatingId).toBe('r18');
  });

  it('削除済みの作品は数えない', async () => {
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}deleted` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c2`, contentTypeId: 'manga', deletedAt: new Date() }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const res = await request(app).get('/api/publishers/overview');
    const item = res.body.find((p: { id: number }) => p.id === publisher.id);
    expect(item).toBeUndefined();
  });

  it('別名があれば名前の配列で返し、無ければ空配列', async () => {
    const withAlias = await db.publisher.create({
      data: { name: `${TEST_PREFIX}al1`, aliases: { create: [{ name: `${TEST_PREFIX}旧名` }] } }
    });
    const without = await db.publisher.create({ data: { name: `${TEST_PREFIX}al2` } });
    for (const p of [withAlias, without]) {
      const content = await db.content.create({
        data: { title: `${TEST_PREFIX}ca${p.id}`, contentTypeId: 'manga' }
      });
      await db.contentPurchase.create({ data: { contentId: content.id, publisherId: p.id } });
    }

    const res = await request(app).get('/api/publishers/overview');
    const a = res.body.find((p: { id: number }) => p.id === withAlias.id);
    const b = res.body.find((p: { id: number }) => p.id === without.id);
    expect(a.aliases).toEqual([`${TEST_PREFIX}旧名`]);
    expect(b.aliases).toEqual([]);
  });
});

describe('GET /api/publishers/:id/profile', () => {
  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).get('/api/publishers/999999/profile');
    expect(res.status).toBe(404);
  });

  it('totalCount を返す', async () => {
    const publisher = await db.publisher.create({ data: { name: `${TEST_PREFIX}profile` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c3`, contentTypeId: 'manga' }
    });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const res = await request(app).get(`/api/publishers/${publisher.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.totalCount).toBe(1);
    expect(res.body.name).toBe(`${TEST_PREFIX}profile`);
  });
});
