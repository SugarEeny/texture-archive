// @vitest-environment node
/**
 * 支出の一覧（`GET /inbox/purchases`）の結合テスト。
 *
 * テーブル統合（CollectedPurchase 廃止）により、この口は `CollectedMetadata` を
 * `price != null` で絞ったビューになった。**投函の口はここには無い** —— 買った事実は
 * 採録の封筒（`POST /inbox/collected` の `purchase`）に入る。金額の訂正口
 * （旧 `PATCH /inbox/purchases/:id`）も廃止された（金額を作品へ書く経路は存在しない）。
 *
 * `createTestApp` を使わず express を手組みするのは、あちらが errorHandler を
 * ルータより先に登録しており HttpError の status を検証できないため
 * （inbox.test.ts と同じ理由・同じ形）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// platform / content を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test125.db');
const db = createDb(`file:${testDbPath}`);
// 実 data/ を指すとユーザーの実データを触るため隔離する（inbox.test.ts と同じ理由）
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-purchase-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');
const BASE = '2026-03-01T13:24:00.000Z';
const OLDER = '2024-05-02T21:07:00.000Z';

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

let platformId = 0;

/**
 * 採録行を直接作る。`price` を渡した行だけが「購入のある採録」＝支出の母集団に入る
 * （投函の口 `POST /inbox/collected` を経由してもよいが、ここでは DB へ直接書いて
 * 一覧の絞り込み・並びだけに焦点を当てる）
 */
async function createCollected(
  externalId: string,
  over: { purchasedAt?: string; price?: number; priceRecordId?: string; timeKnown?: boolean } = {}
) {
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.com/work/${externalId}`,
      payload: JSON.stringify({ creators: [], tagNames: [] }),
      moduleVersion: 3,
      missing: JSON.stringify([]),
      collectedAt: new Date('2026-08-23T00:00:00.000Z'),
      ...(over.price !== undefined
        ? {
            purchasedAt: new Date(over.purchasedAt ?? BASE),
            purchasedTimeKnown: over.timeKnown ?? true,
            price: over.price,
            currency: 'JPY'
          }
        : {}),
      priceRecordId: over.priceRecordId
    },
    select: { id: true }
  });
}

beforeEach(async () => {
  await db.priceRecord.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  // db push 直後の DB はマスタが空なので、FK が要求するものはここで用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const platform = await db.platform.create({ data: { name: PLATFORM }, select: { id: true } });
  platformId = platform.id;
});
afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /inbox/purchases', () => {
  beforeEach(async () => {
    await createCollected('X0001', { price: 1188 });
    await createCollected('X0002', { purchasedAt: OLDER, price: 1320 });
    // 購入の無い採録（一覧の母集団から外れることを見るため）
    await createCollected('X0003');
  });

  it('購入のある行だけを新しい順に返す（購入の無い採録は母集団から外れる）', async () => {
    const res = await request(app).get('/api/inbox/purchases');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((i: { externalId: string }) => i.externalId)).toEqual([
      'X0001',
      'X0002'
    ]);
    expect(res.body.items[0]).toMatchObject({
      platform: PLATFORM,
      currency: 'JPY',
      linked: false
    });
    // Decimal をそのまま JSON にすると内部表現が出るので数値へ落としている
    expect(typeof res.body.items[0].price).toBe('number');
  });

  it('時刻不明の購入日は YYYY-MM-DD で返す（時刻ありは ISO のまま）', async () => {
    await createCollected('X0009', {
      purchasedAt: '2026-03-01T00:00:00.000Z',
      price: 500,
      timeKnown: false
    });
    const res = await request(app).get('/api/inbox/purchases');
    const byId = Object.fromEntries(
      res.body.items.map((i: { externalId: string; purchasedAt: string }) => [
        i.externalId,
        i.purchasedAt
      ])
    );
    expect(byId.X0009).toBe('2026-03-01');
    expect(byId.X0001).toMatch(/T.*Z$/);
  });

  it('contentId / priceRecord / counts / baseResolved は返さない（廃止された投函応答の形を引き継がない）', async () => {
    const res = await request(app).get('/api/inbox/purchases');

    expect(res.body).not.toHaveProperty('counts');
    for (const item of res.body.items) {
      expect(item).not.toHaveProperty('contentId');
      expect(item).not.toHaveProperty('priceRecord');
      expect(item).not.toHaveProperty('baseResolved');
      expect(item).not.toHaveProperty('priceRecordId');
    }
  });

  it('linked=false / linked=true で紐付け済みかどうかを絞れる', async () => {
    const content = await db.content.create({
      data: { title: '購入テスト作品', contentTypeId: 'manga' },
      select: { id: true }
    });
    const paid = await db.priceRecord.create({
      data: { contentId: content.id, priceType: 'paid', price: 1188, currency: 'JPY' },
      select: { id: true }
    });
    await db.collectedMetadata.update({
      where: { platformId_externalId: { platformId, externalId: 'X0001' } },
      data: { priceRecordId: paid.id }
    });

    const unlinked = await request(app).get('/api/inbox/purchases?linked=false');
    const linked = await request(app).get('/api/inbox/purchases?linked=true');

    expect(unlinked.body.items.map((i: { externalId: string }) => i.externalId)).toEqual(['X0002']);
    expect(linked.body.items).toHaveLength(1);
    expect(linked.body.items[0]).toMatchObject({ externalId: 'X0001', linked: true });
  });

  it('未登録のプラットフォームで絞り込んでも 400 にせず空で返す（検索であって投函ではない）', async () => {
    const res = await request(app).get('/api/inbox/purchases?platform=知らないサイト');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it('ページングは採録の一覧と同じ規則', async () => {
    const res = await request(app).get('/api/inbox/purchases?page=2&pageSize=1');

    expect(res.body.page).toBe(2);
    expect(res.body.pageSize).toBe(1);
    expect(res.body.items).toHaveLength(1);
  });

  it('platform と externalId を併用すると鍵の完全一致に絞れる', async () => {
    const res = await request(app).get(
      `/api/inbox/purchases?platform=${encodeURIComponent(PLATFORM)}&externalId=X0001`
    );

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { externalId: string }) => i.externalId)).toEqual(['X0001']);
  });

  it('未知の externalId は空配列で 200', async () => {
    const res = await request(app).get('/api/inbox/purchases?externalId=知らない鍵');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it('platformId が数値でなければ 400 にせず空配列で 200', async () => {
    const res = await request(app).get('/api/inbox/purchases?platformId=abc');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it('platformId と linked を併用できる（別プラットフォームの購入は混ざらない）', async () => {
    const other = await db.platform.create({
      data: { name: 'べつのサイト'.normalize('NFC') },
      select: { id: true }
    });
    await db.collectedMetadata.create({
      data: {
        platformId: other.id,
        externalId: 'X0001',
        url: 'https://example.com/other/X0001',
        payload: JSON.stringify({ creators: [], tagNames: [] }),
        moduleVersion: 3,
        missing: JSON.stringify([]),
        collectedAt: new Date('2026-08-23T00:00:00.000Z'),
        purchasedAt: new Date(BASE),
        price: 500,
        currency: 'JPY'
      }
    });

    const res = await request(app).get(
      `/api/inbox/purchases?platformId=${platformId}&linked=false`
    );

    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { externalId: string }) => i.externalId)).toEqual([
      'X0001',
      'X0002'
    ]);
    expect(res.body.items.every((i: { platformId: number }) => i.platformId === platformId)).toBe(
      true
    );
  });

  it('role=user は 403（実支払額はオーナーの個人情報）', async () => {
    const res = await request(userApp).get('/api/inbox/purchases');
    expect(res.status).toBe(403);
  });
});

describe('廃止された投函・訂正の口', () => {
  it('POST /inbox/purchases はもう無い（買った事実は封筒の purchase で送る）', async () => {
    const res = await request(app)
      .post('/api/inbox/purchases')
      .send({ platform: PLATFORM, moduleVersion: 3, items: [] });

    expect(res.status).toBe(404);
  });

  it('PATCH /inbox/purchases/:id はもう無い（作品へ金額を書く経路は attach 以外に無い）', async () => {
    const created = await createCollected('X0001', { price: 1188 });

    const res = await request(app)
      .patch(`/api/inbox/purchases/${created.id}`)
      .send({ price: 999, currency: 'USD' });

    expect(res.status).toBe(404);
  });
});
