// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { createWriteGuard } from '../../helpers/writeGuard';
import { errorHandler } from '../../middleware/errorHandler';
import { COLLECTED_LIMITS } from '../../helpers/inbox/collectedSchema';
import { createSiteTermsRouter } from './index';

// siteTermAlias / platform を deleteMany するため専用 numbered DB を使う（共有 test.db だと他テストと並列衝突する）
const db = createTestDb('test140.db');

/** 本番と同じく writeGuard を通す（GET 以外は admin 限定）。errorHandler は HttpError の extra を JSON に載せる */
function buildApp(role: 'admin' | 'user' = 'admin') {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createWriteGuard());
  app.use('/api', createSiteTermsRouter(db));
  app.use(errorHandler);
  return app;
}
const app = buildApp();
const userApp = buildApp('user');

// GET の並びは platform 名 → kind → sourceTerm。名前の順が id の順と逆になるように作って、id 順で返していないことを見る
const PLATFORM_LATE = '用語テストZ';
const PLATFORM_EARLY = '用語テストA';
let platformZ = 0;
let platformA = 0;

beforeEach(async () => {
  await db.siteTermAlias.deleteMany();
  await db.platform.deleteMany();
  const z = await db.platform.create({ data: { name: PLATFORM_LATE } });
  const a = await db.platform.create({ data: { name: PLATFORM_EARLY } });
  platformZ = z.id;
  platformA = a.id;
  // db push 直後の DB はマスタが空なので、FK 相当の contentType / maturityRating を upsert で用意する
  await Promise.all([
    db.contentType.upsert({
      where: { id: 'voice' },
      update: {},
      create: { id: 'voice', name: '音声作品' }
    }),
    db.contentType.upsert({
      where: { id: 'manga' },
      update: {},
      create: { id: 'manga', name: '漫画' }
    }),
    db.maturityRating.upsert({
      where: { id: 'all' },
      update: {},
      create: { id: 'all', name: '全年齢' }
    }),
    db.maturityRating.upsert({
      where: { id: 'r18' },
      update: {},
      create: { id: 'r18', name: 'R18' }
    })
  ]);
});
afterAll(async () => {
  await db.$disconnect();
});

const alias = (platformId: number, kind: string, sourceTerm: string, targetId: string) =>
  db.siteTermAlias.create({ data: { platformId, kind, sourceTerm, targetId } });

const rows = () =>
  db.siteTermAlias.findMany({
    orderBy: { id: 'asc' },
    select: { platformId: true, kind: true, sourceTerm: true, targetId: true }
  });

describe('GET /api/term-aliases', () => {
  it('対応が無ければ空配列', async () => {
    const res = await request(app).get('/api/term-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('DTO に platform 名と寄せ先の表示名を同梱し、platform 名 → kind → sourceTerm の順で返す', async () => {
    const zb = await alias(platformZ, 'workFormat', '漫画', 'manga');
    const za = await alias(platformZ, 'ageRating', '全年齢', 'all');
    const ab = await alias(platformA, 'workFormat', 'ボイス', 'voice');

    const res = await request(app).get('/api/term-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: ab.id,
        platformId: platformA,
        platform: PLATFORM_EARLY,
        kind: 'workFormat',
        sourceTerm: 'ボイス',
        targetId: 'voice',
        target: '音声作品'
      },
      {
        id: za.id,
        platformId: platformZ,
        platform: PLATFORM_LATE,
        kind: 'ageRating',
        sourceTerm: '全年齢',
        targetId: 'all',
        target: '全年齢'
      },
      {
        id: zb.id,
        platformId: platformZ,
        platform: PLATFORM_LATE,
        kind: 'workFormat',
        sourceTerm: '漫画',
        targetId: 'manga',
        target: '漫画'
      }
    ]);
  });

  it('?platformId=N で絞り込める', async () => {
    await alias(platformZ, 'workFormat', '漫画', 'manga');
    await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app).get(`/api/term-aliases?platformId=${platformA}`);

    expect(res.status).toBe(200);
    expect(res.body.map((r: { platformId: number }) => r.platformId)).toEqual([platformA]);
  });

  it('?kind= で絞り込める', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');
    await alias(platformA, 'ageRating', '全年齢', 'all');

    const res = await request(app).get('/api/term-aliases?kind=ageRating');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].kind).toBe('ageRating');
  });

  it('?kind と ?platformId を同時に指定できる', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');
    await alias(platformA, 'ageRating', '全年齢', 'all');
    await alias(platformZ, 'ageRating', '全年齢', 'all');

    const res = await request(app).get(`/api/term-aliases?kind=ageRating&platformId=${platformA}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ platformId: platformA, kind: 'ageRating' });
  });

  it('?platformId が数値でなければ 400', async () => {
    const res = await request(app).get('/api/term-aliases?platformId=abc');

    expect(res.status).toBe(400);
  });

  it('?kind が未知の値なら 400', async () => {
    const res = await request(app).get('/api/term-aliases?kind=publisher');

    expect(res.status).toBe(400);
  });

  it('マスタから targetId が消えていれば target は null で行は残る', async () => {
    const row = await alias(platformA, 'workFormat', '古い形式', 'removed-type');

    const res = await request(app).get('/api/term-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: row.id,
        platformId: platformA,
        platform: PLATFORM_EARLY,
        kind: 'workFormat',
        sourceTerm: '古い形式',
        targetId: 'removed-type',
        target: null
      }
    ]);
  });

  it('role=user でも読める（writeGuard は GET を素通しする）', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(userApp).get('/api/term-aliases');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });
});

describe('POST /api/term-aliases', () => {
  it('201 で作成し、名前同梱の DTO を返す', async () => {
    const res = await request(app)
      .post('/api/term-aliases')
      .send({ platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      platformId: platformA,
      platform: PLATFORM_EARLY,
      kind: 'workFormat',
      sourceTerm: '漫画',
      targetId: 'manga',
      target: '漫画'
    });
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ]);
  });

  it('sourceTerm は NFD・前後空白付きでも NFC・trim 済みで保存する', async () => {
    const nfc = 'ボイス・ASMR'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);

    const res = await request(app)
      .post('/api/term-aliases')
      .send({
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: `  ${nfd}  `,
        targetId: 'voice'
      });

    expect(res.status).toBe(201);
    expect(res.body.sourceTerm).toBe(nfc);
    expect((await rows())[0].sourceTerm).toBe(nfc);
  });

  it('同じ (platformId, kind, sourceTerm) は 409（NFD で送っても同鍵）', async () => {
    const nfc = 'ボイス'.normalize('NFC');
    await alias(platformA, 'workFormat', nfc, 'voice');

    const res = await request(app)
      .post('/api/term-aliases')
      .send({
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: nfc.normalize('NFD'),
        targetId: 'manga'
      });

    expect(res.status).toBe(409);
    expect(await rows()).toHaveLength(1);
  });

  it('kind が違えば同じ platformId・同じ表記でも別行として作れる', async () => {
    await alias(platformA, 'workFormat', '全年齢', 'manga');

    const res = await request(app)
      .post('/api/term-aliases')
      .send({ platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' });

    expect(res.status).toBe(201);
    expect(await rows()).toHaveLength(2);
  });

  it('未登録の platformId は 400 で何も書かない（作らない）', async () => {
    const res = await request(app)
      .post('/api/term-aliases')
      .send({ platformId: 999999, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' });

    expect(res.status).toBe(400);
    expect(await rows()).toEqual([]);
    expect(await db.platform.count()).toBe(2);
  });

  it('kind に対して誤ったマスタの targetId は 400（workFormat に MaturityRating の id）', async () => {
    const res = await request(app)
      .post('/api/term-aliases')
      .send({
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: '全年齢向け',
        targetId: 'all'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('作品形式');
    expect(await rows()).toEqual([]);
  });

  it('kind に対して誤ったマスタの targetId は 400（ageRating に ContentType の id）', async () => {
    const res = await request(app)
      .post('/api/term-aliases')
      .send({
        platformId: platformA,
        kind: 'ageRating',
        sourceTerm: '漫画向け',
        targetId: 'manga'
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('レーティング');
    expect(await rows()).toEqual([]);
  });

  it.each([
    [
      'sourceTerm が空',
      { platformId: 1, kind: 'workFormat', sourceTerm: '   ', targetId: 'manga' }
    ],
    [
      'platformId が 0',
      { platformId: 0, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ],
    [
      'platformId が文字列',
      { platformId: '1', kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ],
    ['kind が未知', { platformId: 1, kind: 'publisher', sourceTerm: '漫画', targetId: 'manga' }],
    ['targetId が空', { platformId: 1, kind: 'workFormat', sourceTerm: '漫画', targetId: '' }],
    [
      '未知のキー',
      { platformId: 1, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga', note: 'x' }
    ]
  ])('形式外（%s）は 400 で issues を返す', async (_label, body) => {
    const res = await request(app).post('/api/term-aliases').send(body);

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.issues)).toBe(true);
  });

  it('role=user は 403（writeGuard）', async () => {
    const res = await request(userApp)
      .post('/api/term-aliases')
      .send({ platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' });

    expect(res.status).toBe(403);
    expect(await rows()).toEqual([]);
  });
});

describe('PUT /api/term-aliases/:id', () => {
  it('targetId だけを更新できる', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app).put(`/api/term-aliases/${row.id}`).send({ targetId: 'voice' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: row.id,
      sourceTerm: '漫画',
      targetId: 'voice',
      target: '音声作品'
    });
  });

  it('sourceTerm だけを更新でき、正規化して保存する', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');
    const nfc = 'ボイス・ASMR'.normalize('NFC');

    const res = await request(app)
      .put(`/api/term-aliases/${row.id}`)
      .send({ sourceTerm: ` ${nfc.normalize('NFD')} ` });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: row.id, sourceTerm: nfc, targetId: 'manga' });
  });

  it('platformId を含めると 400（付け替えは削除して作り直す）', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app)
      .put(`/api/term-aliases/${row.id}`)
      .send({ platformId: platformZ, targetId: 'voice' });

    expect(res.status).toBe(400);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ]);
  });

  it('kind を含めると 400（更新後の kind は既存行の kind）', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app)
      .put(`/api/term-aliases/${row.id}`)
      .send({ kind: 'ageRating', targetId: 'all' });

    expect(res.status).toBe(400);
    expect(await rows()).toEqual([
      { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ]);
  });

  it('空のボディは 400（何も変えない更新を通さない）', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app).put(`/api/term-aliases/${row.id}`).send({});

    expect(res.status).toBe(400);
  });

  it('既存行の kind に対して誤ったマスタの targetId は 400', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app).put(`/api/term-aliases/${row.id}`).send({ targetId: 'all' });

    expect(res.status).toBe(400);
    expect((await rows())[0].targetId).toBe('manga');
  });

  it('存在しない id は 404、数値でない id も 404', async () => {
    expect(
      (await request(app).put('/api/term-aliases/999999').send({ targetId: 'voice' })).status
    ).toBe(404);
    expect(
      (await request(app).put('/api/term-aliases/abc').send({ targetId: 'voice' })).status
    ).toBe(404);
  });

  it('sourceTerm を同じプラットフォーム・kind の既存表記に変えると 409', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');
    const row = await alias(platformA, 'workFormat', 'ボイス', 'voice');

    const res = await request(app).put(`/api/term-aliases/${row.id}`).send({ sourceTerm: '漫画' });

    expect(res.status).toBe(409);
  });

  it('role=user は 403', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(userApp)
      .put(`/api/term-aliases/${row.id}`)
      .send({ targetId: 'voice' });

    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/term-aliases/:id', () => {
  it('200 で消える', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(app).delete(`/api/term-aliases/${row.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(await rows()).toEqual([]);
  });

  it('存在しない id は 404', async () => {
    expect((await request(app).delete('/api/term-aliases/999999')).status).toBe(404);
    expect((await request(app).delete('/api/term-aliases/abc')).status).toBe(404);
  });

  it('role=user は 403', async () => {
    const row = await alias(platformA, 'workFormat', '漫画', 'manga');

    const res = await request(userApp).delete(`/api/term-aliases/${row.id}`);

    expect(res.status).toBe(403);
    expect(await rows()).toHaveLength(1);
  });
});

describe('POST /api/term-aliases/remember', () => {
  it('created / updated / unchanged が items と同じ順で返る', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');
    await alias(platformA, 'ageRating', '全年齢', 'all');

    const res = await request(app)
      .post('/api/term-aliases/remember')
      .send({
        items: [
          { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'voice' },
          { platformId: platformA, kind: 'workFormat', sourceTerm: 'ボイス', targetId: 'voice' },
          { platformId: platformA, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' }
        ]
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      results: [
        {
          platformId: platformA,
          kind: 'workFormat',
          sourceTerm: '漫画',
          targetId: 'voice',
          outcome: 'updated'
        },
        {
          platformId: platformA,
          kind: 'workFormat',
          sourceTerm: 'ボイス',
          targetId: 'voice',
          outcome: 'created'
        },
        {
          platformId: platformA,
          kind: 'ageRating',
          sourceTerm: '全年齢',
          targetId: 'all',
          outcome: 'unchanged'
        }
      ]
    });
  });

  it('未登録の targetId が 1 件でもあれば 400（どの item かを載せる）で何も書かない', async () => {
    const res = await request(app)
      .post('/api/term-aliases/remember')
      .send({
        items: [
          { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' },
          {
            platformId: platformA,
            kind: 'workFormat',
            sourceTerm: 'ゲーム',
            targetId: 'game-unknown'
          }
        ]
      });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      field: 'targetId',
      index: 1,
      item: {
        platformId: platformA,
        kind: 'workFormat',
        sourceTerm: 'ゲーム',
        targetId: 'game-unknown'
      }
    });
    expect(await rows()).toEqual([]);
  });

  it('items が空なら 400', async () => {
    const res = await request(app).post('/api/term-aliases/remember').send({ items: [] });

    expect(res.status).toBe(400);
  });

  it(`items が ${COLLECTED_LIMITS.arrayItems} 件を超えると 400（境界の ${COLLECTED_LIMITS.arrayItems} 件は通る）`, async () => {
    const item = (i: number) => ({
      platformId: platformA,
      kind: 'workFormat' as const,
      sourceTerm: `見出し${i}`,
      targetId: 'manga'
    });

    const over = await request(app)
      .post('/api/term-aliases/remember')
      .send({ items: Array.from({ length: COLLECTED_LIMITS.arrayItems + 1 }, (_, i) => item(i)) });
    expect(over.status).toBe(400);
    expect(await rows()).toEqual([]);

    const exact = await request(app)
      .post('/api/term-aliases/remember')
      .send({ items: Array.from({ length: COLLECTED_LIMITS.arrayItems }, (_, i) => item(i)) });
    expect(exact.status).toBe(200);
    expect(await rows()).toHaveLength(COLLECTED_LIMITS.arrayItems);
  });

  it('未知のキーは 400（strict）', async () => {
    const res = await request(app)
      .post('/api/term-aliases/remember')
      .send({
        items: [
          { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
        ],
        dryRun: true
      });

    expect(res.status).toBe(400);
  });

  it("固定パス remember が '/term-aliases/:id' に飲まれない（role=user でも 403 で 404 にならない）", async () => {
    const res = await request(userApp)
      .post('/api/term-aliases/remember')
      .send({
        items: [
          { platformId: platformA, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
        ]
      });

    expect(res.status).toBe(403);
    expect(await rows()).toEqual([]);
  });
});

describe('Platform 削除との関係', () => {
  it('Platform を消すと対応表が道連れになる（onDelete: Cascade）', async () => {
    await alias(platformA, 'workFormat', '漫画', 'manga');
    await alias(platformZ, 'workFormat', '漫画', 'manga');

    await db.platform.delete({ where: { id: platformA } });

    expect(await rows()).toEqual([
      { platformId: platformZ, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    ]);
  });
});
