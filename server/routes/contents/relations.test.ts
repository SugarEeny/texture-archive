// @vitest-environment node
/**
 * 関連付けの書き込み API と GET /relation-url-matches。
 * contents / content_relations を無条件 deleteMany するため専用 numbered DB（test281）を使う。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createWriteGuard } from '../../helpers/writeGuard';
import { createContentsRouter } from '../contents';
import { createRelationUrlMatchesRouter } from '../relationUrlMatches';

const db = createTestDb('test281.db');

function appFor(user: Parameters<typeof stubAuth>[0]) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth(user));
  app.use('/api', createWriteGuard());
  app.use('/api', createContentsRouter(db, '/tmp/test-data'));
  app.use('/api', createRelationUrlMatchesRouter(db));
  app.use(errorHandler);
  return app;
}
const app = appFor({ role: 'admin' });
const restricted = appFor({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: true });

let a: number;
let b: number;

async function make(title: string, data: Record<string, unknown> = {}): Promise<number> {
  const c = await db.content.create({ data: { title, contentTypeId: 'manga', ...data } });
  return c.id;
}

const add = (id: number, body: object) =>
  request(app).post(`/api/contents/${id}/relations`).send(body);
const patch = (id: number, relationId: number, body: object) =>
  request(app).patch(`/api/contents/${id}/relations/${relationId}`).send(body);
const remove = (id: number, relationId: number) =>
  request(app).delete(`/api/contents/${id}/relations/${relationId}`);
const rows = () => db.contentRelation.findMany({ orderBy: { id: 'asc' } });

async function addOk(id: number, body: object): Promise<number> {
  const res = await add(id, body);
  expect(res.status).toBe(201);
  return (await rows()).at(-1)!.id;
}

async function clear() {
  await db.content.deleteMany({ where: { parentContentId: { not: null } } });
  await db.content.deleteMany();
  await db.platform.deleteMany();
}

beforeAll(async () => {
  await ensureTestUser(db);
  for (const id of ['all', 'r18']) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
});

beforeEach(async () => {
  await clear();
  a = await make('A');
  b = await make('B');
});

afterAll(async () => {
  await clear();
  await db.$disconnect();
});

describe('POST /contents/:id/relations', () => {
  it('所持の相手を追加し、両側の payload を返せる', async () => {
    const res = await add(a, { partnerContentId: b, role: 'prequel', note: '  前日譚  ' });
    expect(res.status).toBe(201);
    expect(res.body.relations).toMatchObject([
      { role: 'prequel', note: '前日譚', work: { id: b } }
    ]);
    expect(res.body.nextWork).toBeNull();
    expect(await rows()).toMatchObject([{ contentId: b, partnerContentId: a, role: 'sequel' }]);
  });

  it('未所持の相手は URL を正規化して保存し、空のメモは null', async () => {
    const res = await add(a, {
      externalTitle: ' 続編 ',
      externalUrl: 'Example.com/posts/1',
      role: 'sequel',
      note: '   '
    });
    expect(res.status).toBe(201);
    expect(res.body.nextWork).toMatchObject({ source: 'relation' });
    expect(await rows()).toMatchObject([
      {
        partnerContentId: null,
        externalTitle: '続編',
        externalUrl: 'https://example.com/posts/1',
        note: null,
        pairKey: `u:${a}:example.com/posts/1`
      }
    ]);
  });

  it('バリアントから登録すると本体に付き、相手のバリアントも本体へ寄せる', async () => {
    const av = await make('A版', { parentContentId: a });
    const bv = await make('B版', { parentContentId: b });
    const res = await add(av, { partnerContentId: bv, role: 'related' });
    expect(res.status).toBe(201);
    expect(res.body.relations).toMatchObject([{ work: { id: b } }]);
    expect(await rows()).toMatchObject([{ contentId: a, partnerContentId: b }]);
  });

  it('自分自身・同じ家族は 400', async () => {
    const av = await make('A版', { parentContentId: a });
    expect((await add(a, { partnerContentId: a, role: 'related' })).status).toBe(400);
    expect((await add(a, { partnerContentId: av, role: 'related' })).status).toBe(400);
    expect((await add(av, { partnerContentId: a, role: 'related' })).status).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it('相手が存在しない・ゴミ箱なら 400', async () => {
    const trashed = await make('消', { deletedAt: new Date() });
    expect((await add(a, { partnerContentId: 999999, role: 'related' })).status).toBe(400);
    expect((await add(a, { partnerContentId: trashed, role: 'related' })).status).toBe(400);
  });

  it('作品が存在しない・ゴミ箱なら 404', async () => {
    const trashed = await make('消', { deletedAt: new Date() });
    expect((await add(999999, { partnerContentId: b, role: 'related' })).status).toBe(404);
    expect((await add(trashed, { partnerContentId: b, role: 'related' })).status).toBe(404);
  });

  it('同じ組は向き・役割が違っても 409、同じ URL の未所持も 409', async () => {
    await addOk(a, { partnerContentId: b, role: 'sequel' });
    expect((await add(b, { partnerContentId: a, role: 'related' })).status).toBe(409);
    await addOk(a, { externalTitle: 'x', externalUrl: 'https://example.com/x', role: 'full' });
    const dup = { externalTitle: 'y', externalUrl: 'http://www.example.com/x/', role: 'related' };
    expect((await add(a, dup)).status).toBe(409);
  });

  it('同時に送っても 1 件だけ成功し、残りは 409', async () => {
    const results = await Promise.all(
      [1, 2].map(() => add(a, { partnerContentId: b, role: 'related' }))
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ['役割なし', { partnerContentId: 1 }],
    ['未知の役割', { partnerContentId: 1, role: 'x' }],
    ['相手なし', { role: 'related' }],
    ['所持と未所持の両方', { role: 'related', partnerContentId: 1, externalTitle: 'x' }],
    ['URL なし', { role: 'related', externalTitle: 'x' }],
    ['題名が空', { role: 'related', externalTitle: ' ', externalUrl: 'https://e.com' }],
    [
      '題名が長い',
      { role: 'related', externalTitle: 'x'.repeat(301), externalUrl: 'https://e.com' }
    ],
    ['http でない', { role: 'related', externalTitle: 'x', externalUrl: 'javascript:alert(1)' }],
    ['メモが長い', { role: 'related', partnerContentId: 1, note: 'x'.repeat(201) }]
  ])('%s は 400', async (_name, body) => {
    expect((await add(a, body)).status).toBe(400);
  });

  it('管理者以外は 403', async () => {
    const res = await request(restricted)
      .post(`/api/contents/${a}/relations`)
      .send({ partnerContentId: b, role: 'related' });
    expect(res.status).toBe(403);
  });
});

describe('PATCH /contents/:id/relations/:relationId', () => {
  it('開いている側から見た役割で向きを組み直す', async () => {
    const id = await addOk(a, { partnerContentId: b, role: 'sequel', note: 'm' });
    const res = await patch(b, id, { role: 'sequel' });
    expect(res.status).toBe(200);
    expect(res.body.relations).toMatchObject([{ role: 'sequel', note: 'm', work: { id: a } }]);
    expect(await rows()).toMatchObject([{ id, contentId: b, partnerContentId: a }]);
  });

  it('メモだけ変えると役割と向きはそのまま、null で消せる', async () => {
    const id = await addOk(a, { partnerContentId: b, role: 'sequel' });
    await patch(b, id, { note: 'n' });
    expect(await rows()).toMatchObject([{ contentId: a, role: 'sequel', note: 'n' }]);
    await patch(a, id, { note: null });
    expect((await rows())[0].note).toBeNull();
  });

  it('未所持の題名と URL を直すと鍵も張り替える', async () => {
    const id = await addOk(a, {
      externalTitle: 'x',
      externalUrl: 'https://example.com/x',
      role: 'full'
    });
    const res = await patch(a, id, { externalTitle: 'y', externalUrl: 'example.com/y' });
    expect(res.status).toBe(200);
    expect(await rows()).toMatchObject([
      { externalTitle: 'y', role: 'full', pairKey: `u:${a}:example.com/y` }
    ]);
  });

  it('未所持を所持へ置き換える（メモと登録日は残す）', async () => {
    const id = await addOk(a, {
      externalTitle: 'x',
      externalUrl: 'https://example.com/x',
      role: 'prequel',
      note: 'memo'
    });
    const before = (await rows())[0];
    const res = await patch(a, id, { partnerContentId: b });
    expect(res.status).toBe(200);
    expect(res.body.relations).toMatchObject([{ id, role: 'prequel', work: { id: b } }]);
    expect(await rows()).toMatchObject([
      {
        id,
        contentId: b,
        partnerContentId: a,
        role: 'sequel',
        externalTitle: null,
        externalUrl: null,
        note: 'memo',
        createdAt: before.createdAt,
        pairKey: `c:${a}:${b}`
      }
    ]);
  });

  it('置き換え先と既に結ばれていれば 409', async () => {
    await addOk(a, { partnerContentId: b, role: 'related' });
    const id = await addOk(a, {
      externalTitle: 'x',
      externalUrl: 'https://example.com/x',
      role: 'full'
    });
    expect((await patch(a, id, { partnerContentId: b })).status).toBe(409);
  });

  it('所持の行に相手や外部の項目を付けると 400', async () => {
    const c = await make('C');
    const id = await addOk(a, { partnerContentId: b, role: 'related' });
    expect((await patch(a, id, { partnerContentId: c })).status).toBe(400);
    expect((await patch(a, id, { externalTitle: 'x' })).status).toBe(400);
    expect((await patch(a, id, { externalUrl: 'https://example.com' })).status).toBe(400);
  });

  it('置き換えと外部の項目の同時指定、不正な値は 400', async () => {
    const id = await addOk(a, {
      externalTitle: 'x',
      externalUrl: 'https://example.com/x',
      role: 'full'
    });
    expect((await patch(a, id, { partnerContentId: b, externalTitle: 'y' })).status).toBe(400);
    expect((await patch(a, id, { externalUrl: 'ftp://x' })).status).toBe(400);
    expect((await patch(a, id, { role: 'x' })).status).toBe(400);
    expect((await patch(a, id, { partnerContentId: a })).status).toBe(400);
  });

  it('その作品のものでない relationId は 404', async () => {
    const c = await make('C');
    const id = await addOk(a, { partnerContentId: b, role: 'related' });
    expect((await patch(c, id, { note: 'x' })).status).toBe(404);
    expect((await patch(a, 999999, { note: 'x' })).status).toBe(404);
    expect((await remove(c, id)).status).toBe(404);
    expect((await request(app).delete(`/api/contents/${a}/relations/abc`)).status).toBe(404);
    expect(await rows()).toHaveLength(1);
  });
});

describe('DELETE /contents/:id/relations/:relationId', () => {
  it('相手側（バリアント）からも消せて、残りを返す', async () => {
    const bv = await make('B版', { parentContentId: b });
    const id = await addOk(a, { partnerContentId: b, role: 'related' });
    const res = await remove(bv, id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ relations: [], nextWork: null });
    expect(await rows()).toEqual([]);
  });
});

describe('GET /relation-url-matches', () => {
  const match = (url: string, target = app) =>
    request(target).get('/api/relation-url-matches').query({ url });
  const ids = (res: request.Response) => res.body.matches.map((m: { id: number }) => m.id);

  it('表記の違いを無視して一致した作品を返す', async () => {
    const platform = await db.platform.create({ data: { name: '販売' } });
    const hit = await make('当たり', {
      url: 'Example.com/posts/1/',
      platformId: platform.id,
      thumbnailPath: 'x.webp'
    });
    await make('別', { url: 'https://example.com/posts/10' });
    const res = await match('https://www.example.com/posts/1?utm_source=a#top');
    expect(res.status).toBe(200);
    expect(res.body.matches).toEqual([
      {
        id: hit,
        title: '当たり',
        thumbnailUrl: `/api/media/${hit}/thumbnail`,
        contentTypeId: 'manga',
        platformName: '販売'
      }
    ]);
  });

  it('% と _ を含む URL・日本語のパス', async () => {
    const special = await make('記号', { url: 'https://example.com/a_b%20c' });
    await make('紛らわしい', { url: 'https://example.com/aXb%20c' });
    const japanese = await make('日本語', { url: 'https://example.com/作品/1' });
    expect(ids(await match('https://example.com/a_b%20c'))).toEqual([special]);
    expect(ids(await match('https://example.com/%E4%BD%9C%E5%93%81/1'))).toEqual([japanese]);
    expect(ids(await match('https://example.com/作品/1'))).toEqual([japanese]);
  });

  it('バリアントに当たれば本体を返し、重複させない', async () => {
    await db.content.update({ where: { id: a }, data: { url: 'https://example.com/v' } });
    await make('版', { parentContentId: a, url: 'https://example.com/v' });
    await make('版2', { parentContentId: b, url: 'https://example.com/v' });
    expect(ids(await match('https://example.com/v'))).toEqual([a, b]);
  });

  it('最大 10 件', async () => {
    for (let i = 0; i < 11; i += 1) await make(`t${i}`, { url: 'https://example.com/m' });
    expect(ids(await match('https://example.com/m'))).toHaveLength(10);
  });

  it('ゴミ箱と視聴制限で見えない作品は返さない', async () => {
    const url = 'https://example.com/s';
    await make('消', { url, deletedAt: new Date() });
    const r18 = await make('R18', { url, maturityRatingId: 'r18' });
    const hiddenMain = await make('R18本体', { maturityRatingId: 'r18' });
    await make('版', { url, parentContentId: hiddenMain, maturityRatingId: 'all' });
    const ok = await make('OK', { url, maturityRatingId: 'all' });
    expect(ids(await match(url, restricted))).toEqual([ok]);
    expect(ids(await match(url))).toEqual([r18, hiddenMain, ok]);
  });

  it('壊れた url・未指定は空配列', async () => {
    expect((await match('javascript:alert(1)')).body).toEqual({ matches: [] });
    expect((await request(app).get('/api/relation-url-matches')).body).toEqual({ matches: [] });
  });
});
