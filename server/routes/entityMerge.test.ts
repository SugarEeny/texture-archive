// @vitest-environment node
/**
 * クリエイター・出版社（サークル）・シリーズ・プラットフォームの統合 API
 * （`POST /api/{creators|publishers|series|platforms}/merge/preview` と `.../merge`）。
 *
 * Series/Publisher/Creator 系のマスタ行を deleteMany するため専用 numbered DB（test179）を使う。
 *
 * `createEntityMergeRouter` を本番（server/index.ts）と同じ並び（creators/publishers/series
 * より前）でマウントする。実際に確認したところ、既存の各ルータに `POST /:id` 形の単一パラメータ
 * ルート（":id" が "merge" という文字列を飲み得る形）は無く（PUT/DELETE のみ）、
 * 逆順でマウントしても本テストは通った。実害は無いが、`apiScopeRules.ts` 側は
 * 総称ルールが数値 id までしか見ないため専用ルールが要る（`/tags/remap` と同じ理由）のと
 * 足並みを揃え、production と同じ並びをここでも固定しておく。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { stubAuth } from '../test/stubAuth';
import { createWriteGuard } from '../helpers/writeGuard';
import { errorHandler } from '../middleware/errorHandler';
import { requiredScopeFor } from '../helpers/apiScopeRules';
import { createEntityMergeRouter } from './entityMerge';
import { createSeriesRouter } from './series';
import { createPublishersRouter } from './publishers';
import { createCreatorsRouter } from './creators';

const db = createTestDb('test179.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-entity-merge-route-'));

/** 本番と同じく writeGuard を通す（GET 以外は admin 限定）。順序も本番（server/index.ts）と揃える */
function buildApp(role: 'admin' | 'user' = 'admin') {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createWriteGuard());
  app.use('/api', createEntityMergeRouter(db, dataDir));
  app.use('/api', createSeriesRouter(db));
  app.use('/api', createPublishersRouter(db, dataDir));
  app.use('/api', createCreatorsRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp();
const userApp = buildApp('user');

async function makeSeries(title: string): Promise<number> {
  return (await db.series.create({ data: { title } })).id;
}
async function makePublisher(name: string): Promise<number> {
  return (await db.publisher.create({ data: { name } })).id;
}
async function makeCreator(
  name: string,
  distinguishingText: string | null = null
): Promise<number> {
  return (await db.creator.create({ data: { name, distinguishingText } })).id;
}

/** アイコンのファイルを置いて iconPath に入れる（統合での引き継ぎ・掃除を見るため） */
async function putIcon(kind: 'publishers' | 'creators', id: number): Promise<string> {
  const rel = `${kind}/${id}/icon-test.png`;
  fs.mkdirSync(path.join(dataDir, kind, String(id)), { recursive: true });
  fs.writeFileSync(path.join(dataDir, rel), 'x');
  const data = { iconPath: rel };
  if (kind === 'publishers') await db.publisher.update({ where: { id }, data });
  else await db.creator.update({ where: { id }, data });
  return rel;
}

beforeEach(async () => {
  // FK の都合で従属側から消す
  await db.userFavoriteSeries.deleteMany();
  await db.seriesAlias.deleteMany();
  await db.userFavoritePublisher.deleteMany();
  await db.publisherLink.deleteMany();
  await db.publisherAlias.deleteMany();
  await db.userFavoriteCreator.deleteMany();
  await db.creatorLink.deleteMany();
  await db.creatorAlias.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.content.deleteMany();
  await db.platformAlias.deleteMany();
  await db.platform.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.series.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
});

afterAll(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

describe('POST /api/series/merge(/preview)', () => {
  it('下見 → 実行の往復', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');

    const preview = await request(app)
      .post('/api/series/merge/preview')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(preview.status).toBe(200);
    expect(preview.body.finalName).toBe('新シリーズ');
    expect(preview.body.newAliases).toEqual(['旧シリーズ']);

    const applied = await request(app)
      .post('/api/series/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(applied.status).toBe(200);
    // 下見 = 実行（同じ計算を通るので finalName・newAliases・counts が完全一致する）
    expect(applied.body).toEqual(preview.body);
    expect(await db.series.count({ where: { id: from } })).toBe(0);
  });

  it('下見は書き込まない', async () => {
    const from = await makeSeries('旧シリーズ');
    const to = await makeSeries('新シリーズ');

    const res = await request(app)
      .post('/api/series/merge/preview')
      .send({ fromId: from, toId: to, keepName: 'to' });

    expect(res.status).toBe(200);
    expect(await db.series.count({ where: { id: from } })).toBe(1);
  });
});

describe('POST /api/publishers/merge(/preview)', () => {
  it('下見 → 実行の往復', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');

    const preview = await request(app)
      .post('/api/publishers/merge/preview')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(preview.status).toBe(200);

    const applied = await request(app)
      .post('/api/publishers/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(applied.status).toBe(200);
    expect(applied.body).toEqual(preview.body);
    expect(await db.publisher.count({ where: { id: from } })).toBe(0);
  });

  it('残す側が自分のアイコンを持つなら、消える側のアイコンは消える', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    await putIcon('publishers', from);
    const toIcon = await putIcon('publishers', to);

    await request(app)
      .post('/api/publishers/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(fs.existsSync(path.join(dataDir, 'publishers', String(from)))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, toIcon))).toBe(true);
  });

  it('残す側にアイコンが無ければ引き継ぎ、画像は残る', async () => {
    const from = await makePublisher('元サークル');
    const to = await makePublisher('先サークル');
    const fromIcon = await putIcon('publishers', from);

    await request(app)
      .post('/api/publishers/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    const after = await db.publisher.findUnique({ where: { id: to } });
    expect(after?.iconPath).toBe(fromIcon);
    expect(fs.existsSync(path.join(dataDir, fromIcon))).toBe(true);
  });
});

describe('POST /api/creators/merge(/preview)', () => {
  it('下見 → 実行の往復', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');

    const preview = await request(app)
      .post('/api/creators/merge/preview')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(preview.status).toBe(200);

    const applied = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(applied.status).toBe(200);
    expect(applied.body).toEqual(preview.body);
    expect(await db.creator.count({ where: { id: from } })).toBe(0);
  });

  it('残す側が自分のアイコンを持つなら、消える側のアイコンは消える', async () => {
    const from = await makeCreator('元の人');
    const to = await makeCreator('先の人');
    await putIcon('creators', from);
    const toIcon = await putIcon('creators', to);

    await request(app).post('/api/creators/merge').send({ fromId: from, toId: to, keepName: 'to' });
    expect(fs.existsSync(path.join(dataDir, 'creators', String(from)))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, toIcon))).toBe(true);
  });

  it('残す側が自分のカバーを持つなら、消える側のカバーは消える。持たなければ引き継いで残る', async () => {
    const putCover = async (id: number) => {
      const rel = `creator-covers/${id}/banner-test.png`;
      fs.mkdirSync(path.join(dataDir, 'creator-covers', String(id)), { recursive: true });
      fs.writeFileSync(path.join(dataDir, rel), 'x');
      await db.creator.update({ where: { id }, data: { coverPath: rel } });
      return rel;
    };
    const from1 = await makeCreator('元の人1');
    const to1 = await makeCreator('先の人1');
    await putCover(from1);
    await putCover(to1);
    await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from1, toId: to1, keepName: 'to' });
    expect(fs.existsSync(path.join(dataDir, 'creator-covers', String(from1)))).toBe(false);

    const from2 = await makeCreator('元の人2');
    const to2 = await makeCreator('先の人2');
    const fromCover = await putCover(from2);
    await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from2, toId: to2, keepName: 'to' });
    expect((await db.creator.findUnique({ where: { id: to2 } }))?.coverPath).toBe(fromCover);
    expect(fs.existsSync(path.join(dataDir, fromCover))).toBe(true);
  });

  it('存在しない id は404', async () => {
    const to = await makeCreator('先クリエイター');
    const res = await request(app)
      .post('/api/creators/merge/preview')
      .send({ fromId: 999999, toId: to, keepName: 'to' });
    expect(res.status).toBe(404);
  });

  it('同じ名前の購読プランが両方にあれば下見・実行ともに409', async () => {
    const from = await makeCreator('元クリエイター');
    const to = await makeCreator('先クリエイター');
    await db.subscriptionPlan.create({ data: { authorId: from, name: 'ベーシック', tier: 1 } });
    await db.subscriptionPlan.create({ data: { authorId: to, name: 'ベーシック', tier: 1 } });

    const preview = await request(app)
      .post('/api/creators/merge/preview')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(preview.status).toBe(409);

    const applied = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(applied.status).toBe(409);
  });

  it('自分自身との統合は400', async () => {
    const a = await makeCreator('A');
    const res = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: a, toId: a, keepName: 'to' });
    expect(res.status).toBe(400);
  });

  it('未知キーは400', async () => {
    const from = await makeCreator('A');
    const to = await makeCreator('B');
    const res = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from, toId: to, keepName: 'to', extra: 'x' });
    expect(res.status).toBe(400);
  });

  it('keepName が to/from 以外なら400', async () => {
    const from = await makeCreator('A');
    const to = await makeCreator('B');
    const res = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from, toId: to, keepName: 'both' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/platforms/merge(/preview)', () => {
  const body = (fromId: number, toId: number) => ({ fromId, toId, keepName: 'to' });

  beforeEach(async () => {
    await db.contentType.upsert({
      where: { id: 'manga' },
      create: { id: 'manga', name: '漫画' },
      update: {}
    });
  });

  it('下見は counts を返し（お気に入りは無い）、実行で from が消え旧名が別名になる', async () => {
    const from = (await db.platform.create({ data: { name: '旧PF' } })).id;
    const to = (await db.platform.create({ data: { name: '新PF' } })).id;
    await db.content.create({
      data: { title: '作品', contentTypeId: 'manga', platformId: from, externalId: 'a' }
    });
    await db.platformDomain.create({ data: { platformId: from, domain: 'old-pf.example.com' } });

    const preview = await request(app).post('/api/platforms/merge/preview').send(body(from, to));
    expect(preview.status).toBe(200);
    expect(preview.body.counts).toEqual({
      contents: 1,
      contracts: 0,
      domains: 1,
      inboxRows: 0,
      inboxDropped: 0,
      aliases: 0
    });
    expect(await db.platform.count({ where: { id: from } })).toBe(1);

    const applied = await request(app).post('/api/platforms/merge').send(body(from, to));
    expect(applied.status).toBe(200);
    expect(await db.platform.count({ where: { id: from } })).toBe(0);
    expect((await db.platformAlias.findUnique({ where: { name: '旧PF' } }))?.platformId).toBe(to);
  });

  it('種別違い + 作品ありは409', async () => {
    const from = (await db.platform.create({ data: { name: '旧PF', type: 'purchase' } })).id;
    const to = (await db.platform.create({ data: { name: '新PF', type: 'subscription' } })).id;
    await db.content.create({
      data: { title: '作品', contentTypeId: 'manga', platformId: from }
    });
    const res = await request(app).post('/api/platforms/merge').send(body(from, to));
    expect(res.status).toBe(409);
  });

  it('自分自身は400・未存在は404', async () => {
    const a = (await db.platform.create({ data: { name: 'A' } })).id;
    expect((await request(app).post('/api/platforms/merge').send(body(a, a))).status).toBe(400);
    expect((await request(app).post('/api/platforms/merge').send(body(999999, a))).status).toBe(
      404
    );
  });

  it('捨てた採録のサムネのファイルもルート経由で消え、残る行の分は残る', async () => {
    const from = (await db.platform.create({ data: { name: '旧PF' } })).id;
    const to = (await db.platform.create({ data: { name: '新PF' } })).id;
    const thumb = (id: number, key: string) => {
      const rel = `.inbox/thumbnails/route-${id}-${key}.jpg`;
      fs.mkdirSync(path.dirname(path.join(dataDir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dataDir, rel), 'x');
      return rel;
    };
    const mk = (platformId: number, externalId: string, thumbnailPath: string) =>
      db.collectedMetadata.create({
        data: {
          platformId,
          externalId,
          url: 'https://example.com/x',
          payload: '{}',
          moduleVersion: 1,
          collectedAt: new Date(),
          thumbnailPath
        }
      });
    const droppedThumb = thumb(from, 'both');
    const keptThumb = thumb(to, 'both');
    await mk(from, 'both', droppedThumb);
    await mk(to, 'both', keptThumb);

    const res = await request(app).post('/api/platforms/merge').send(body(from, to));
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(dataDir, droppedThumb))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, keptThumb))).toBe(true);
  });

  it('role=user は403で何も変わらない', async () => {
    const from = (await db.platform.create({ data: { name: '旧PF' } })).id;
    const to = (await db.platform.create({ data: { name: '新PF' } })).id;
    const res = await request(userApp).post('/api/platforms/merge').send(body(from, to));
    expect(res.status).toBe(403);
    expect(await db.platform.count({ where: { id: from } })).toBe(1);
  });
});

describe('権限', () => {
  it('role=user は403（writeGuard）', async () => {
    const from = await makeCreator('A');
    const to = await makeCreator('B');
    const res = await request(userApp)
      .post('/api/creators/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(res.status).toBe(403);
    // 実際には何も変わっていない
    expect(await db.creator.count({ where: { id: from } })).toBe(1);
  });

  it('role=admin は通る', async () => {
    const from = await makeCreator('A');
    const to = await makeCreator('B');
    const res = await request(app)
      .post('/api/creators/merge')
      .send({ fromId: from, toId: to, keepName: 'to' });
    expect(res.status).toBe(200);
  });

  // 総称ルール（`/${N}`）は数値 id までしか見ないので、専用ルールが無いと fail-closed で 403 になる
  it('API キーは master:write が要る', () => {
    for (const segment of ['creators', 'publishers', 'series', 'platforms']) {
      expect(requiredScopeFor('POST', `/${segment}/merge`)).toBe('master:write');
      expect(requiredScopeFor('POST', `/${segment}/merge/preview`)).toBe('master:write');
    }
  });
});
