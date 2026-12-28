// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createCreatorsRouter } from './creators';
import { stubAuth } from '../test/stubAuth';

// content を作成・削除するため専用 numbered DB を使う（.claude/rules/testing.md）
const testDbPath = path.resolve(__dirname, '../../prisma/test33.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let app!: express.Express;

beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creator_overview_test_'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createCreatorsRouter(db, tmpDataDir));

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'illust' },
    create: { id: 'illust', name: 'イラスト' },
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

const TEST_PREFIX = '__creator_overview_test__';

async function cleanup() {
  await db.contentCreatorAssignment.deleteMany({});
  await db.contentSubscription.deleteMany({});
  await db.contentSocialMedia.deleteMany({});
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  await db.creator.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/creators/overview', () => {
  it('作品が0件のクリエイターは一覧に含めない', async () => {
    await db.creator.create({ data: { name: `${TEST_PREFIX}zero` } });
    const res = await request(app).get('/api/creators/overview');
    expect(res.status).toBe(200);
    const item = res.body.find((c: { name: string }) => c.name === `${TEST_PREFIX}zero`);
    expect(item).toBeUndefined();
  });

  it('assignment 経由の作品数を contentCount として返す', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}assign` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c1`, contentTypeId: 'manga' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
    });

    const res = await request(app).get('/api/creators/overview');
    const item = res.body.find((c: { id: number }) => c.id === creator.id);
    expect(item).toBeDefined();
    expect(item.contentCount).toBe(1);
  });

  it('thumbnails に maturityRatingId を含める', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}maturity` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c4`, contentTypeId: 'manga', maturityRatingId: 'r18' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
    });

    const res = await request(app).get('/api/creators/overview');
    const item = res.body.find((c: { id: number }) => c.id === creator.id);
    expect(item.thumbnails[0].maturityRatingId).toBe('r18');
  });

  it('サブスクリプション作品（authorId 直接参照）の作品数も含める', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}sub` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c2`, contentTypeId: 'manga' }
    });
    await db.contentSubscription.create({ data: { contentId: content.id, authorId: creator.id } });

    const res = await request(app).get('/api/creators/overview');
    const item = res.body.find((c: { id: number }) => c.id === creator.id);
    expect(item.contentCount).toBe(1);
  });

  it('削除済み（deletedAt 有り）の作品は数えない', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}deleted` } });
    const content = await db.content.create({
      data: { title: `${TEST_PREFIX}c3`, contentTypeId: 'manga', deletedAt: new Date() }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: creator.id, creatorTypeId: 'author' }
    });

    const res = await request(app).get('/api/creators/overview');
    const item = res.body.find((c: { id: number }) => c.id === creator.id);
    expect(item).toBeUndefined();
  });

  it('バリアント子（parentContentId 有り）の作品は数えない', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}variant` } });
    const parent = await db.content.create({
      data: { title: `${TEST_PREFIX}parent`, contentTypeId: 'manga' }
    });
    const child = await db.content.create({
      data: { title: `${TEST_PREFIX}child`, contentTypeId: 'manga', parentContentId: parent.id }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: child.id, creatorId: creator.id, creatorTypeId: 'author' }
    });

    const res = await request(app).get('/api/creators/overview');
    const item = res.body.find((c: { id: number }) => c.id === creator.id);
    expect(item).toBeUndefined();
  });

  it('別名があれば名前の配列で返し、無ければ空配列', async () => {
    const withAlias = await db.creator.create({
      data: { name: `${TEST_PREFIX}al1`, aliases: { create: [{ name: `${TEST_PREFIX}旧名` }] } }
    });
    const without = await db.creator.create({ data: { name: `${TEST_PREFIX}al2` } });
    for (const cr of [withAlias, without]) {
      const content = await db.content.create({
        data: { title: `${TEST_PREFIX}ca${cr.id}`, contentTypeId: 'manga' }
      });
      await db.contentCreatorAssignment.create({
        data: { contentId: content.id, creatorId: cr.id, creatorTypeId: 'author' }
      });
    }

    const res = await request(app).get('/api/creators/overview');
    const a = res.body.find((c: { id: number }) => c.id === withAlias.id);
    const b = res.body.find((c: { id: number }) => c.id === without.id);
    expect(a.aliases).toEqual([`${TEST_PREFIX}旧名`]);
    expect(b.aliases).toEqual([]);
  });
});

describe('GET /api/creators/:id/profile', () => {
  it('adult を返す（未設定は null）', async () => {
    const t = await db.creator.create({ data: { name: `${TEST_PREFIX}pa-t`, adult: true } });
    const n = await db.creator.create({ data: { name: `${TEST_PREFIX}pa-n` } });
    const rt = await request(app).get(`/api/creators/${t.id}/profile`);
    const rn = await request(app).get(`/api/creators/${n.id}/profile`);
    expect(rt.body.adult).toBe(true);
    expect(rn.body.adult).toBeNull();
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).get('/api/creators/999999/profile');
    expect(res.status).toBe(404);
  });

  it('役割ごとの内訳を roleCounts として返す', async () => {
    const creator = await db.creator.create({ data: { name: `${TEST_PREFIX}profile` } });
    const c1 = await db.content.create({
      data: { title: `${TEST_PREFIX}p1`, contentTypeId: 'manga' }
    });
    const c2 = await db.content.create({
      data: { title: `${TEST_PREFIX}p2`, contentTypeId: 'manga' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: c1.id, creatorId: creator.id, creatorTypeId: 'author' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: c2.id, creatorId: creator.id, creatorTypeId: 'illust' }
    });

    const res = await request(app).get(`/api/creators/${creator.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.totalCount).toBe(2);
    const authorRole = res.body.roleCounts.find((r: { roleId: string }) => r.roleId === 'author');
    const illustRole = res.body.roleCounts.find((r: { roleId: string }) => r.roleId === 'illust');
    expect(authorRole.count).toBe(1);
    expect(illustRole.count).toBe(1);
  });
});
