// @vitest-environment node
/**
 * 採録の解決結果（`GET /inbox/collected/:id/resolved`）の結合テスト。
 *
 * 突き合わせの真理値表は `helpers/inbox/resolveCollected.test.ts` が持つ。こちらは HTTP の
 * 見え方 — 応答の形、`?contentId=` で出し分ける `hasDescription` / `hasListPrice` /
 * `hasPaidPrice` のマトリクス、`purchase`（買った事実）の中身、404 / 400 / 403、
 * **何も書かない**こと ——を固定する。
 *
 * この口だけ `money:read` で、`purchase.price` は実支払額をそのまま返してよい
 * （取り込みダイアログが「記録される金額」を見せるための唯一の理由）。一方で
 * `hasPaidPrice` / `hasListPrice` は**真偽だけ**で、他の作品の paid/list の額そのものは
 * 混ざらないことを別に固定する（真偽と実額を混同すると money:read の意味が薄れる）。
 *
 * content / priceRecord / collectedMetadata / platform / creatorRoleAlias / siteTermAlias /
 * creator(Alias) / publisher(Alias) / series(Alias) を deleteMany する加害側なので
 * 専用 numbered DB を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

const db = createTestDb('test137.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-resolved-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');
const EXTERNAL_ID = 'X0001';
/** 応答に混ざっていないことを文字列で探すための金額。採番された id に含まれない長い桁にする */
const PAID_AMOUNT = 43218765;
const PURCHASE_AMOUNT = 87654321;
const LIST_AMOUNT = 22223333;
const PURCHASED_AT = '2026-01-25T15:06:00.000Z';

function buildApp(role = 'admin') {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(stubAuth({ role }));
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

const app = buildApp();
const userApp = buildApp('user');

type Body = Record<string, unknown>;

let platformId = 0;

/** 投函して採録 id を返す */
async function collect(payloadOver: Body = {}, externalId = EXTERNAL_ID): Promise<number> {
  const res = await request(app)
    .post('/api/inbox/collected')
    .send({
      platform: PLATFORM,
      externalId,
      url: `https://example.com/work/${externalId}`,
      moduleVersion: 3,
      collectedAt: '2026-08-23T01:02:03.000Z',
      missing: [],
      payload: { title: '採録した作品', creators: [], tagNames: [], ...payloadOver }
    });
  expect(res.status).toBe(201);
  return res.body.id as number;
}

async function createContent(over: Record<string, unknown> = {}): Promise<number> {
  const created = await db.content.create({
    data: { title: '作品', contentTypeId: 'manga', ...over },
    select: { id: true }
  });
  return created.id;
}

const createPaid = (contentId: number) =>
  db.priceRecord.create({
    data: { contentId, priceType: 'paid', price: PAID_AMOUNT, currency: 'JPY' },
    select: { id: true }
  });

const createList = (contentId: number) =>
  db.priceRecord.create({
    data: { contentId, priceType: 'list', price: LIST_AMOUNT, currency: 'JPY' },
    select: { id: true }
  });

/** 採録行へ買った事実を書く。`priceRecordId` を渡すと紐付け済み（linked: true）になる */
const withPurchase = (
  id: number,
  over: { price?: number; priceRecordId?: string; purchasedAt?: string; timeKnown?: boolean } = {}
) =>
  db.collectedMetadata.update({
    where: { id },
    data: {
      purchasedAt: new Date(over.purchasedAt ?? PURCHASED_AT),
      purchasedTimeKnown: over.timeKnown ?? true,
      price: over.price ?? PURCHASE_AMOUNT,
      currency: 'JPY',
      priceRecordId: over.priceRecordId
    }
  });

const resolved = (id: number | string, query = '', from = app) =>
  request(from).get(`/api/inbox/collected/${id}/resolved${query}`);

beforeEach(async () => {
  await db.priceRecord.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.creatorRoleAlias.deleteMany();
  await db.siteTermAlias.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  // 別名の解決テスト（本名 → 別名）が作る行。子（別名表）を先に消す
  await db.creatorAlias.deleteMany();
  await db.publisherAlias.deleteMany();
  await db.seriesAlias.deleteMany();
  // プラン（作者を Restrict で参照）は作者より先に消す
  await db.collectedPlan.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await Promise.all([
    db.contentType.upsert({
      where: { id: 'manga' },
      create: { id: 'manga', name: '漫画' },
      update: {}
    }),
    db.contentType.upsert({
      where: { id: 'article' },
      create: { id: 'article', name: '記事' },
      update: {}
    }),
    db.creatorType.upsert({
      where: { id: 'author' },
      create: { id: 'author', name: '作者' },
      update: {}
    }),
    db.maturityRating.upsert({
      where: { id: 'all' },
      create: { id: 'all', name: '全年齢' },
      update: {}
    })
  ]);
  platformId = (await db.platform.create({ data: { name: PLATFORM }, select: { id: true } })).id;
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /api/inbox/collected/:id/resolved — 形', () => {
  it('collected（一覧 DTO と同じキー集合）/ resolved / linkedContent / purchase / hasDescription / hasListPrice / hasPaidPrice を返す', async () => {
    await db.creatorRoleAlias.create({
      data: { platformId, sourceRole: '原作', creatorTypeId: 'author' }
    });
    const id = await collect({
      creators: [{ name: '山田', sourceRole: '原作' }],
      tagNames: ['連載']
    });

    const res = await resolved(id);
    const listed = await request(app).get('/api/inbox/collected');

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      [
        'articleBody',
        'collected',
        'hasDescription',
        'hasListPrice',
        'hasCollectedArticle',
        'hasPaidPrice',
        'linkedContent',
        'planSuggestion',
        'purchase',
        'resolved'
      ].sort()
    );
    expect(res.body.articleBody).toBeNull();
    // 一覧の DTO と同じ形（読む側が 2 種類の形を覚えなくて済む）
    expect(Object.keys(res.body.collected).sort()).toEqual(
      Object.keys(listed.body.items[0]).sort()
    );
    expect(res.body.collected.id).toBe(id);
    expect(res.body.resolved).toEqual({
      creators: [{ name: '山田', sourceRole: '原作', roleId: 'author', creatorId: null }],
      primaryCreator: null,
      tags: [{ name: '連載', tagIds: [], tagTitles: [] }],
      publisher: null,
      series: null,
      workFormat: null,
      ageRating: null
    });
  });

  it('articleBody は /resolved のトップレベルだけが本文を返し、collected には載らない', async () => {
    const id = await collect({ articleBody: '  # 見出し\n\n本文\n' });

    const res = await resolved(id);

    expect(res.status).toBe(200);
    expect(res.body.articleBody).toBe('  # 見出し\n\n本文\n');
    expect(res.body.collected.payload).not.toHaveProperty('articleBody');
    expect(res.body.collected.articleBodyLength).toBe('  # 見出し\n\n本文\n'.length);
  });

  it('resolved に workFormat / ageRating が payload と同じ表記で載る（対応表で引ければ id、無ければ null）', async () => {
    await db.siteTermAlias.create({
      data: { platformId, kind: 'workFormat', sourceTerm: '漫画', targetId: 'manga' }
    });
    const id = await collect({ workFormat: '漫画', ageRating: '未登録のレーティング' });

    const res = await resolved(id);

    expect(res.body.resolved.workFormat).toEqual({ name: '漫画', contentTypeId: 'manga' });
    expect(res.body.resolved.ageRating).toEqual({
      name: '未登録のレーティング',
      maturityRatingId: null
    });
  });

  it('linkedContent は同じ鍵の作品（collected.linkedContent と同じ値）、無ければ null', async () => {
    const id = await collect();
    expect((await resolved(id)).body.linkedContent).toBeNull();

    const contentId = await createContent({ platformId, externalId: EXTERNAL_ID, title: '紐付き' });

    const res = await resolved(id);
    expect(res.body.linkedContent).toEqual({ id: contentId, title: '紐付き', deletedAt: null });
    expect(res.body.collected.linkedContent).toEqual(res.body.linkedContent);
  });
});

describe('GET /api/inbox/collected/:id/resolved — 別名（本名 → 別名の順で解決）', () => {
  it('出版社・シリーズは本名に無くても別名に登録した表記で id に当たる', async () => {
    const alphaPublisher = await db.publisher.create({ data: { name: 'アルファ出版' } });
    await db.publisherAlias.create({
      data: { name: '旧アルファ社名', publisherId: alphaPublisher.id }
    });
    const alphaSeries = await db.series.create({ data: { title: 'アルファシリーズ' } });
    await db.seriesAlias.create({ data: { name: '旧アルファ題', seriesId: alphaSeries.id } });

    const id = await collect({ publisher: '旧アルファ社名', seriesName: '旧アルファ題' });

    const res = await resolved(id);

    expect(res.body.resolved.publisher).toEqual({ name: '旧アルファ社名', id: alphaPublisher.id });
    expect(res.body.resolved.series).toEqual({ name: '旧アルファ題', id: alphaSeries.id });
  });

  it('クリエイターは本名に無くても別名に登録した表記が単独ならその id に当たる', async () => {
    const beta = await db.creator.create({ data: { name: 'ベータ太郎' } });
    await db.creatorAlias.create({ data: { name: 'ベータのペンネーム', creatorId: beta.id } });

    const id = await collect({ primaryCreator: 'ベータのペンネーム' });

    const res = await resolved(id);

    expect(res.body.resolved.primaryCreator).toEqual({
      name: 'ベータのペンネーム',
      creatorId: beta.id
    });
  });

  it('クリエイターは本名と別名が別人を指せば null（人物を推測しない）', async () => {
    // 本名「ガンマ表記」の人物と、その文字列を別名に持つ別人が両方居る状況
    await db.creator.create({ data: { name: 'ガンマ表記' } });
    const gammaByAlias = await db.creator.create({ data: { name: 'ガンマ本名' } });
    await db.creatorAlias.create({ data: { name: 'ガンマ表記', creatorId: gammaByAlias.id } });

    const id = await collect({ primaryCreator: 'ガンマ表記' });

    const res = await resolved(id);

    expect(res.body.resolved.primaryCreator).toEqual({ name: 'ガンマ表記', creatorId: null });
  });
});

describe('GET /api/inbox/collected/:id/resolved — purchase（買った事実）', () => {
  it('購入の無い採録は null', async () => {
    const id = await collect();

    const res = await resolved(id);

    expect(res.body.purchase).toBeNull();
  });

  it('購入があれば日時・金額・通貨・linked を返す（未紐付けは linked: false）', async () => {
    const id = await collect();
    await withPurchase(id);

    const res = await resolved(id);

    expect(res.body.purchase).toEqual({
      purchasedAt: new Date(PURCHASED_AT).toISOString(),
      price: PURCHASE_AMOUNT,
      currency: 'JPY',
      linked: false
    });
  });

  // 時刻を出さないサイトの購入日。日時の形で返すと、画面が無い時刻（09:00 など）を出す
  it('時刻不明の購入日は YYYY-MM-DD で返す', async () => {
    const id = await collect();
    await withPurchase(id, { purchasedAt: '2026-03-01T00:00:00.000Z', timeKnown: false });

    const res = await resolved(id);

    expect(res.body.purchase?.purchasedAt).toBe('2026-03-01');
  });

  it('priceRecordId が入っていれば linked: true', async () => {
    const id = await collect();
    const contentId = await createContent();
    const paid = await createPaid(contentId);
    await withPurchase(id, { priceRecordId: paid.id });

    const res = await resolved(id);

    expect(res.body.purchase?.linked).toBe(true);
  });
});

describe('GET /api/inbox/collected/:id/resolved — ?contentId=', () => {
  it('contentId 無しなら hasDescription / hasListPrice / hasPaidPrice は null', async () => {
    const id = await collect();
    const contentId = await createContent();
    await createPaid(contentId);
    await createList(contentId);

    const res = await resolved(id);

    expect(res.body.hasDescription).toBeNull();
    expect(res.body.hasListPrice).toBeNull();
    expect(res.body.hasPaidPrice).toBeNull();
    expect(res.body.hasCollectedArticle).toBeNull();
  });

  it('hasCollectedArticle は contentId 指定時、この採録から作った記事が家族（本体 + 子）にあるときだけ true', async () => {
    const id = await collect();
    const otherId = await collect({}, 'X0002');
    const article = (over: Record<string, unknown>) =>
      createContent({ contentTypeId: 'article', ...over });
    const withMine = await createContent();
    await article({ parentContentId: withMine, articleCollectedId: id });
    const withOthers = await createContent();
    await article({ parentContentId: withOthers, articleCollectedId: otherId });
    const withPlain = await createContent();
    await article({ parentContentId: withPlain });
    // 本体自身が記事（子ではなく本体に採録の印がある）
    const mainArticle = await article({ articleCollectedId: id });
    // 別の家族の記事は数えない
    const elsewhere = await createContent();
    const stranger = await createContent();
    await article({ parentContentId: stranger, articleCollectedId: id });
    const get = async (cid: number) => (await resolved(id, `?contentId=${cid}`)).body;

    expect((await get(withMine)).hasCollectedArticle).toBe(true);
    expect((await get(mainArticle)).hasCollectedArticle).toBe(true);
    expect((await get(withOthers)).hasCollectedArticle).toBe(false);
    expect((await get(withPlain)).hasCollectedArticle).toBe(false);
    expect((await get(elsewhere)).hasCollectedArticle).toBe(false);
  });

  it('hasDescription は Content.description があるときだけ true（article の記事は数えない）', async () => {
    const id = await collect();
    const withArticleOnly = await createContent();
    await createContent({ contentTypeId: 'article', parentContentId: withArticleOnly });
    const withDescription = await createContent();
    await db.content.update({ where: { id: withDescription }, data: { description: '紹介文' } });

    expect((await resolved(id, `?contentId=${withArticleOnly}`)).body.hasDescription).toBe(false);
    expect((await resolved(id, `?contentId=${withDescription}`)).body.hasDescription).toBe(true);
  });

  it('hasListPrice は priceType=list の PriceRecord があるときだけ true（paid だけの作品は false）', async () => {
    const id = await collect();
    const noPrice = await createContent();
    const paidOnly = await createContent();
    await createPaid(paidOnly);
    const withList = await createContent();
    await createList(withList);

    expect((await resolved(id, `?contentId=${noPrice}`)).body.hasListPrice).toBe(false);
    expect((await resolved(id, `?contentId=${paidOnly}`)).body.hasListPrice).toBe(false);
    expect((await resolved(id, `?contentId=${withList}`)).body.hasListPrice).toBe(true);
  });

  it('hasPaidPrice は priceType=paid の PriceRecord があるときだけ true（list だけの作品は false）', async () => {
    const id = await collect();
    const noPrice = await createContent();
    const listOnly = await createContent();
    await createList(listOnly);
    const withPaid = await createContent();
    await createPaid(withPaid);

    expect((await resolved(id, `?contentId=${noPrice}`)).body.hasPaidPrice).toBe(false);
    expect((await resolved(id, `?contentId=${listOnly}`)).body.hasPaidPrice).toBe(false);
    expect((await resolved(id, `?contentId=${withPaid}`)).body.hasPaidPrice).toBe(true);
  });

  it('存在しない作品は 404、正の整数でない値は 400', async () => {
    const id = await collect();

    expect((await resolved(id, '?contentId=999999')).status).toBe(404);
    expect((await resolved(id, '?contentId=abc')).status).toBe(400);
    expect((await resolved(id, '?contentId=0')).status).toBe(400);
    expect((await resolved(id, '?contentId=-1')).status).toBe(400);
  });
});

describe('GET /api/inbox/collected/:id/resolved — planSuggestion（必要額を満たす一番安いプラン）', () => {
  const REQUIRED = { amount: 300, currency: 'JPY' };

  async function setup(plans: { name: string; tier: number; fee: number | null }[]) {
    const creator = await db.creator.create({ data: { name: '山田' }, select: { id: true } });
    for (const p of plans) {
      await db.subscriptionPlan.create({
        data: {
          name: p.name,
          tier: p.tier,
          authorId: creator.id,
          fee: p.fee,
          currency: p.fee === null ? null : 'JPY'
        }
      });
    }
    return creator.id;
  }

  const collectWithFee = (requiredFee: Body | null = REQUIRED, externalId = 'F0001') =>
    collect({ primaryCreator: '山田', ...(requiredFee ? { requiredFee } : {}) }, externalId);

  it('作者のプランから、必要額以上で一番安いものを候補にする', async () => {
    const creatorId = await setup([
      { name: 'ライト', tier: 3, fee: 200 },
      { name: 'スタンダード', tier: 2, fee: 500 },
      { name: 'プレミアム', tier: 1, fee: 1000 }
    ]);
    const id = await collectWithFee();

    const res = await resolved(id);

    expect(res.status).toBe(200);
    expect(res.body.resolved.primaryCreator.creatorId).toBe(creatorId);
    expect(res.body.planSuggestion).toEqual({
      creatorId,
      planId: expect.any(Number),
      name: 'スタンダード',
      fee: 500,
      currency: 'JPY',
      requiredFee: REQUIRED
    });
  });

  it('作者が ID（対応表）で解決されたときも、そのクリエイターのプランから候補を出す', async () => {
    const creatorId = await setup([{ name: 'スタンダード', tier: 2, fee: 500 }]);
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'site-9', creatorId }
    });
    // サイトの表記はマスタに無い名前（改名前）。ID でだけ引ける
    const id = await collect(
      { primaryCreator: '改名前', primaryCreatorExternalId: 'site-9', requiredFee: REQUIRED },
      'F0009'
    );

    const res = await resolved(id);

    expect(res.body.resolved.primaryCreator).toEqual({
      name: '改名前',
      creatorId,
      matchedBy: 'externalId',
      creatorName: '山田'
    });
    expect(res.body.planSuggestion).toMatchObject({ creatorId, name: 'スタンダード', fee: 500 });
  });

  it('必要額が無い / 該当プランが無い / 作者が未解決なら null', async () => {
    await setup([{ name: 'ライト', tier: 3, fee: 200 }]);
    expect((await resolved(await collectWithFee(null, 'F0002'))).body.planSuggestion).toBeNull();
    expect(
      (await resolved(await collectWithFee({ amount: 900, currency: 'JPY' }, 'F0003'))).body
        .planSuggestion
    ).toBeNull();
    const noCreator = await collect({ requiredFee: REQUIRED }, 'X0002');
    expect((await resolved(noCreator)).body.planSuggestion).toBeNull();
  });

  it('?contentId=（編集ページの補完）では候補を出さない', async () => {
    await setup([{ name: 'スタンダード', tier: 2, fee: 500 }]);
    const id = await collectWithFee();
    const contentId = await createContent();

    expect((await resolved(id)).body.planSuggestion).not.toBeNull();
    expect((await resolved(id, `?contentId=${contentId}`)).body.planSuggestion).toBeNull();
  });

  it('採録と同じ platform のサイト上のプランに結ばれたものがあれば、それに絞る', async () => {
    const creatorId = await setup([
      { name: '手で作ったプラン', tier: 2, fee: 400 },
      { name: 'サイトのプラン', tier: 1, fee: 800 }
    ]);
    const site = await db.subscriptionPlan.findFirstOrThrow({ where: { name: 'サイトのプラン' } });
    await db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: 'c1',
        creatorName: '山田',
        planExternalId: 'p1',
        name: 'サイトのプラン',
        fee: 800,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date(),
        planId: site.id
      }
    });

    const res = await resolved(await collectWithFee());

    expect(res.body.planSuggestion).toMatchObject({ creatorId, planId: site.id, fee: 800 });
  });
});

describe('GET /api/inbox/collected/:id/resolved — 認可と不変', () => {
  it('採録 id が存在しない / 数値でないなら 404', async () => {
    expect((await resolved(999999)).status).toBe(404);
    expect((await resolved('abc')).status).toBe(404);
  });

  it('role=user は 403（ルータ先頭の requireAdmin。存在する行でも 404 に化けない）', async () => {
    const id = await collect();

    const res = await resolved(id, '', userApp);

    expect(res.status).toBe(403);
  });

  it('何も書かない: 採録の行・作品の行・マスタの件数が実行前後で同じ', async () => {
    const id = await collect({
      creators: [{ name: '新しい人', sourceRole: '新しい見出し' }],
      primaryCreator: '新しいサークル',
      tagNames: ['新しいタグ'],
      publisher: '新しい出版社',
      seriesName: '新しいシリーズ',
      workFormat: '新しい形式',
      ageRating: '新しいレーティング'
    });
    const contentId = await createContent({ platformId, externalId: EXTERNAL_ID });
    const snapshot = async () => ({
      collected: await db.collectedMetadata.findUniqueOrThrow({ where: { id } }),
      content: await db.content.findUniqueOrThrow({ where: { id: contentId } }),
      counts: await Promise.all([
        db.tag.count(),
        db.creator.count(),
        db.publisher.count(),
        db.series.count(),
        db.creatorRoleAlias.count(),
        db.siteTermAlias.count()
      ])
    });
    const before = await snapshot();

    const res = await resolved(id, `?contentId=${contentId}`);

    expect(res.status).toBe(200);
    expect(await snapshot()).toEqual(before);
  });

  it('hasPaidPrice / hasListPrice は真偽のみで、他の作品の paid/list 額を含まない（purchase.price はこの採録自身の額なので含んでよい）', async () => {
    const id = await collect();
    await withPurchase(id);
    const contentId = await createContent();
    await createPaid(contentId);
    await createList(contentId);

    const res = await resolved(id, `?contentId=${contentId}`);

    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(String(PAID_AMOUNT));
    expect(text).not.toContain(String(LIST_AMOUNT));
    // この口だけ money:read なので、採録自身の購入額は返ってよい
    expect(res.body.purchase.price).toBe(PURCHASE_AMOUNT);
    expect(res.body.hasPaidPrice).toBe(true);
    expect(res.body.hasListPrice).toBe(true);
  });
});
