// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { createWriteGuard } from '../../helpers/writeGuard';
import { errorHandler } from '../../middleware/errorHandler';
import { CREATOR_TYPES } from '../../config/masterData';
import { COLLECTED_LIMITS } from '../../helpers/inbox/collectedSchema';
import { createCreatorRolesRouter } from './index';

// creatorRoleAlias / platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const db = createTestDb('test133.db');

/** 本番と同じく writeGuard を通す（GET 以外は admin 限定）。errorHandler は HttpError の extra を JSON に載せる */
function buildApp(role: 'admin' | 'user' = 'admin') {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createWriteGuard());
  app.use('/api', createCreatorRolesRouter(db));
  app.use(errorHandler);
  return app;
}
const app = buildApp();
const userApp = buildApp('user');

// GET の並びは platform 名 → sourceRole。名前の順が id の順と逆になるように作って、id 順で返していないことを見る
const PLATFORM_LATE = '役割テストZ';
const PLATFORM_EARLY = '役割テストA';
let platformZ = 0;
let platformA = 0;

beforeEach(async () => {
  await db.creatorRoleAlias.deleteMany();
  await db.platform.deleteMany();
  const z = await db.platform.create({ data: { name: PLATFORM_LATE } });
  const a = await db.platform.create({ data: { name: PLATFORM_EARLY } });
  platformZ = z.id;
  platformA = a.id;
  // db push 直後の DB はマスタが空なので、FK が要る役割を起動時投入相当で用意する
  await Promise.all(
    CREATOR_TYPES.map((t) => db.creatorType.upsert({ where: { id: t.id }, update: {}, create: t }))
  );
});
afterAll(async () => {
  await db.$disconnect();
});

const alias = (platformId: number, sourceRole: string, creatorTypeId: string) =>
  db.creatorRoleAlias.create({ data: { platformId, sourceRole, creatorTypeId } });

const rows = () =>
  db.creatorRoleAlias.findMany({
    orderBy: { id: 'asc' },
    select: { platformId: true, sourceRole: true, creatorTypeId: true }
  });

describe('GET /api/role-aliases', () => {
  it('対応が無ければ空配列', async () => {
    const res = await request(app).get('/api/role-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('DTO に platform 名と creatorType 名を同梱し、platform 名 → sourceRole の順で返す', async () => {
    const zb = await alias(platformZ, 'イラスト', 'illust');
    const za = await alias(platformZ, 'あとがき', 'author');
    const ab = await alias(platformA, '声', 'voice');

    const res = await request(app).get('/api/role-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: ab.id,
        platformId: platformA,
        platform: PLATFORM_EARLY,
        sourceRole: '声',
        creatorTypeId: 'voice',
        creatorType: '声優'
      },
      {
        id: za.id,
        platformId: platformZ,
        platform: PLATFORM_LATE,
        sourceRole: 'あとがき',
        creatorTypeId: 'author',
        creatorType: '作者'
      },
      {
        id: zb.id,
        platformId: platformZ,
        platform: PLATFORM_LATE,
        sourceRole: 'イラスト',
        creatorTypeId: 'illust',
        creatorType: 'イラスト'
      }
    ]);
  });

  it('?platformId=N で絞り込める', async () => {
    await alias(platformZ, '原作', 'author');
    await alias(platformA, '原作', 'illust');

    const res = await request(app).get(`/api/role-aliases?platformId=${platformA}`);

    expect(res.status).toBe(200);
    expect(res.body.map((r: { platformId: number }) => r.platformId)).toEqual([platformA]);
  });

  it('?platformId が数値でなければ 400', async () => {
    const res = await request(app).get('/api/role-aliases?platformId=abc');

    expect(res.status).toBe(400);
  });

  it('role=user でも読める（writeGuard は GET を素通しする）', async () => {
    await alias(platformA, '原作', 'author');

    const res = await request(userApp).get('/api/role-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });
});

describe('POST /api/role-aliases', () => {
  it('201 で作成し、名前同梱の DTO を返す', async () => {
    const res = await request(app)
      .post('/api/role-aliases')
      .send({ platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      platformId: platformA,
      platform: PLATFORM_EARLY,
      sourceRole: '原作',
      creatorTypeId: 'author',
      creatorType: '作者'
    });
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' }
    ]);
  });

  it('sourceRole は NFD・前後空白付きでも NFC・trim 済みで保存する', async () => {
    const nfc = 'プロデュース'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await request(app)
      .post('/api/role-aliases')
      .send({ platformId: platformA, sourceRole: `  ${nfd}  `, creatorTypeId: 'author' });

    expect(res.status).toBe(201);
    expect(res.body.sourceRole).toBe(nfc);
    expect((await rows())[0].sourceRole).toBe(nfc);
  });

  it('同じ (platformId, sourceRole) は 409（NFD で送っても同鍵）', async () => {
    const nfc = 'プロデュース'.normalize('NFC');
    await alias(platformA, nfc, 'author');

    const res = await request(app)
      .post('/api/role-aliases')
      .send({ platformId: platformA, sourceRole: nfc.normalize('NFD'), creatorTypeId: 'illust' });

    expect(res.status).toBe(409);
    expect(await rows()).toHaveLength(1);
  });

  it('未登録の platformId は 400 で何も書かない（作らない）', async () => {
    const res = await request(app)
      .post('/api/role-aliases')
      .send({ platformId: 999999, sourceRole: '原作', creatorTypeId: 'author' });

    expect(res.status).toBe(400);
    expect(await rows()).toEqual([]);
    expect(await db.platform.count()).toBe(2);
  });

  it('未登録の creatorTypeId は 400 で何も書かない', async () => {
    const res = await request(app)
      .post('/api/role-aliases')
      .send({ platformId: platformA, sourceRole: '翻訳', creatorTypeId: 'translator' });

    expect(res.status).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it.each([
    ['sourceRole が空', { platformId: 1, sourceRole: '   ', creatorTypeId: 'author' }],
    ['platformId が 0', { platformId: 0, sourceRole: '原作', creatorTypeId: 'author' }],
    ['platformId が文字列', { platformId: '1', sourceRole: '原作', creatorTypeId: 'author' }],
    ['creatorTypeId が空', { platformId: 1, sourceRole: '原作', creatorTypeId: '' }],
    ['未知のキー', { platformId: 1, sourceRole: '原作', creatorTypeId: 'author', note: 'x' }]
  ])('形式外（%s）は 400 で issues を返す', async (_label, body) => {
    const res = await request(app).post('/api/role-aliases').send(body);

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('role=user は 403（writeGuard）', async () => {
    const res = await request(userApp)
      .post('/api/role-aliases')
      .send({ platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' });

    expect(res.status).toBe(403);
    expect(await rows()).toEqual([]);
  });
});

describe('PUT /api/role-aliases/:id', () => {
  it('creatorTypeId だけを更新できる', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(app)
      .put(`/api/role-aliases/${row.id}`)
      .send({ creatorTypeId: 'illust' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: row.id,
      sourceRole: '原作',
      creatorTypeId: 'illust',
      creatorType: 'イラスト'
    });
  });

  it('sourceRole だけを更新でき、正規化して保存する', async () => {
    const row = await alias(platformA, '原作', 'author');
    const nfc = 'プロデュース'.normalize('NFC');

    const res = await request(app)
      .put(`/api/role-aliases/${row.id}`)
      .send({ sourceRole: ` ${nfc.normalize('NFD')} ` });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: row.id, sourceRole: nfc, creatorTypeId: 'author' });
  });

  it('platformId を含めると 400（付け替えは削除して作り直す）', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(app)
      .put(`/api/role-aliases/${row.id}`)
      .send({ platformId: platformZ, creatorTypeId: 'illust' });

    expect(res.status).toBe(400);
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' }
    ]);
  });

  it('空のボディは 400（何も変えない更新を通さない）', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(app).put(`/api/role-aliases/${row.id}`).send({});

    expect(res.status).toBe(400);
  });

  it('未登録の creatorTypeId は 400', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(app)
      .put(`/api/role-aliases/${row.id}`)
      .send({ creatorTypeId: 'translator' });

    expect(res.status).toBe(400);
    expect((await rows())[0].creatorTypeId).toBe('author');
  });

  it('存在しない id は 404、数値でない id も 404', async () => {
    expect(
      (await request(app).put('/api/role-aliases/999999').send({ creatorTypeId: 'illust' })).status
    ).toBe(404);
    expect(
      (await request(app).put('/api/role-aliases/abc').send({ creatorTypeId: 'illust' })).status
    ).toBe(404);
  });

  it('sourceRole を同じプラットフォームの既存表記に変えると 409', async () => {
    await alias(platformA, '原作', 'author');
    const row = await alias(platformA, 'イラスト', 'illust');

    const res = await request(app).put(`/api/role-aliases/${row.id}`).send({ sourceRole: '原作' });

    expect(res.status).toBe(409);
  });

  it('role=user は 403', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(userApp)
      .put(`/api/role-aliases/${row.id}`)
      .send({ creatorTypeId: 'illust' });

    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/role-aliases/:id', () => {
  it('200 で消える', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(app).delete(`/api/role-aliases/${row.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(await rows()).toEqual([]);
  });

  it('存在しない id は 404', async () => {
    expect((await request(app).delete('/api/role-aliases/999999')).status).toBe(404);
    expect((await request(app).delete('/api/role-aliases/abc')).status).toBe(404);
  });

  it('role=user は 403', async () => {
    const row = await alias(platformA, '原作', 'author');

    const res = await request(userApp).delete(`/api/role-aliases/${row.id}`);

    expect(res.status).toBe(403);
    expect(await rows()).toHaveLength(1);
  });
});

describe('POST /api/role-aliases/remember', () => {
  it('created / updated / unchanged が items と同じ順で返る', async () => {
    await alias(platformA, '原作', 'author');
    await alias(platformA, 'イラスト', 'illust');

    const res = await request(app)
      .post('/api/role-aliases/remember')
      .send({
        items: [
          { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust' },
          { platformId: platformA, sourceRole: '声', creatorTypeId: 'voice' },
          { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust' }
        ]
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      results: [
        { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust', outcome: 'updated' },
        { platformId: platformA, sourceRole: '声', creatorTypeId: 'voice', outcome: 'created' },
        {
          platformId: platformA,
          sourceRole: 'イラスト',
          creatorTypeId: 'illust',
          outcome: 'unchanged'
        }
      ]
    });
    expect(await rows()).toEqual([
      { platformId: platformA, sourceRole: '原作', creatorTypeId: 'illust' },
      { platformId: platformA, sourceRole: 'イラスト', creatorTypeId: 'illust' },
      { platformId: platformA, sourceRole: '声', creatorTypeId: 'voice' }
    ]);
  });

  it('未登録の id が 1 件でもあれば 400（どの item かを載せる）で何も書かない', async () => {
    const res = await request(app)
      .post('/api/role-aliases/remember')
      .send({
        items: [
          { platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' },
          { platformId: platformA, sourceRole: '翻訳', creatorTypeId: 'translator' }
        ]
      });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      field: 'creatorTypeId',
      index: 1,
      item: { platformId: platformA, sourceRole: '翻訳', creatorTypeId: 'translator' }
    });
    expect(await rows()).toEqual([]);
  });

  it('items が空なら 400', async () => {
    const res = await request(app).post('/api/role-aliases/remember').send({ items: [] });

    expect(res.status).toBe(400);
  });

  it(`items が ${COLLECTED_LIMITS.arrayItems} 件を超えると 400（境界の ${COLLECTED_LIMITS.arrayItems} 件は通る）`, async () => {
    const item = (i: number) => ({
      platformId: platformA,
      sourceRole: `見出し${i}`,
      creatorTypeId: 'author'
    });

    const over = await request(app)
      .post('/api/role-aliases/remember')
      .send({ items: Array.from({ length: COLLECTED_LIMITS.arrayItems + 1 }, (_, i) => item(i)) });
    expect(over.status).toBe(400);
    expect(await rows()).toEqual([]);

    const exact = await request(app)
      .post('/api/role-aliases/remember')
      .send({ items: Array.from({ length: COLLECTED_LIMITS.arrayItems }, (_, i) => item(i)) });
    expect(exact.status).toBe(200);
    expect(await rows()).toHaveLength(COLLECTED_LIMITS.arrayItems);
  });

  it('未知のキーは 400（strict）', async () => {
    const res = await request(app)
      .post('/api/role-aliases/remember')
      .send({
        items: [{ platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' }],
        dryRun: true
      });

    expect(res.status).toBe(400);
  });

  it("固定パス remember が '/role-aliases/:id' に飲まれない（role=user でも 403 で 404 にならない）", async () => {
    const res = await request(userApp)
      .post('/api/role-aliases/remember')
      .send({ items: [{ platformId: platformA, sourceRole: '原作', creatorTypeId: 'author' }] });

    expect(res.status).toBe(403);
    expect(await rows()).toEqual([]);
  });
});

describe('Platform 削除との関係', () => {
  it('Platform を消すと対応表が道連れになる（onDelete: Cascade）', async () => {
    await alias(platformA, '原作', 'author');
    await alias(platformZ, '原作', 'author');

    await db.platform.delete({ where: { id: platformA } });

    expect(await rows()).toEqual([
      { platformId: platformZ, sourceRole: '原作', creatorTypeId: 'author' }
    ]);
  });
});
