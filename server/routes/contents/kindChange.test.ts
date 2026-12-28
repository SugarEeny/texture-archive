// @vitest-environment node
/**
 * POST /contents/:id/kind のテスト。付け替えの中身は applyKindChange.test.ts が持つので、
 * ここは API の契約（200 のキー / 400 / 404 / 409 とメッセージ）だけを確かめる。
 * content を無条件 deleteMany するため専用 numbered DB（test256）を使う。
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsKindChangeRouter } from './kindChange';

const db = createTestDb('test256.db');
let dataDir: string;
let app: express.Application;
let subId: number;

const make = async (title: string, over: Record<string, unknown> = {}): Promise<number> =>
  (await db.content.create({ data: { title, contentTypeId: 'manga', ...over } })).id;

const post = (id: number | string, body: unknown) =>
  request(app)
    .post(`/api/contents/${id}/kind`)
    .send(body as object);

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-kind-route-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsKindChangeRouter(db, dataDir));
  app.use(errorHandler);
  await db.priceRecord.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentSubscription.deleteMany();
  await db.contentSocialMedia.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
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
  subId = (await db.platform.create({ data: { name: 'Patreon', type: 'subscription' } })).id;
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('POST /api/contents/:id/kind', () => {
  it('200: { id, platformType } を返し、詳細行が付け替わる', async () => {
    const pub = await db.publisher.create({ data: { name: 'サークル' } });
    const id = await make('A');
    await db.contentPurchase.create({ data: { contentId: id, publisherId: pub.id } });
    const res = await post(id, {
      to: 'subscription',
      platformId: subId,
      author: { name: '作者' },
      planId: null
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, platformType: 'subscription' });
    expect(await db.contentSubscription.count({ where: { contentId: id } })).toBe(1);
    expect(await db.contentPurchase.count({ where: { contentId: id } })).toBe(0);
  });

  it('400: 不正な ID / to が不正 / 持ち主が無い・両方 / 同じ種類 / 作者が空', async () => {
    expect((await post('abc', { to: 'purchase', owner: {} })).body.error).toBe(
      '不正な作品 ID です'
    );
    const id = await make('A');
    await db.contentPurchase.create({
      data: { contentId: id, publisherId: (await db.publisher.create({ data: { name: 'p' } })).id }
    });
    const badTo = await post(id, { to: 'x' });
    expect(badTo.status).toBe(400);
    const none = await post(id, { to: 'purchase', owner: {} });
    expect(none.status).toBe(400);
    expect(none.body.error).toContain('どちらかが必須');
    const both = await post(id, {
      to: 'purchase',
      owner: { publisher: { name: 'a' }, author: { name: 'b' } }
    });
    expect(both.body.error).toContain('どちらか一方だけ');
    const same = await post(id, { to: 'purchase', owner: { author: { name: 'a' } } });
    expect(same.body.error).toBe('今と同じ種類です');
    const noAuthor = await post(id, { to: 'social_media', author: { id: null, name: '' } });
    expect(noAuthor.body.error).toBe('作者を入れてください');
  });

  it('404 / 409（ゴミ箱）', async () => {
    expect((await post(99999, { to: 'social_media', author: { name: 'a' } })).status).toBe(404);
    const t = await make('T', { deletedAt: new Date() });
    const res = await post(t, { to: 'social_media', author: { name: 'a' } });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('ゴミ箱にある作品は種類を変えられません');
  });
});
