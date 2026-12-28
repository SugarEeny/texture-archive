// @vitest-environment node
/**
 * 採録と作品を結ぶ鍵を既存作品へ入れる口（`POST /inbox/attach`）の結合テスト。
 *
 * 実データでは作品 70 件のうち `externalId` が入っているものが 0 件で、自動で埋まる経路も
 * 無い。つまり**この口が無いと購入は永久に作品へ付かない**。逆に鍵を上書きできてしまうと
 * 1つ目の紐付けが壊れて元に戻せないので、409 で止まることを重点的に固定する。
 *
 * 買った事実は `CollectedMetadata` の列（purchasedAt/price/currency/priceRecordId）に
 * 同居する。attach は**金額を書かない** —— `purchase` の4値（linked/skipped/none/unresolved）が
 * 印（priceRecordId）を張るか張らないかだけを表し、PriceRecord の作成・値の変更はしない。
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
const testDbPath = path.resolve(__dirname, '../../prisma/test126.db');
const db = createDb(`file:${testDbPath}`);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-attach-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');
const EXTERNAL_ID = 'X0001';
const PURCHASED_AT = '2026-03-01T13:24:00+09:00';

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

const attach = (body: Body) => request(app).post('/api/inbox/attach').send(body);

async function createContent(over: Record<string, unknown> = {}) {
  return db.content.create({
    data: { title: '紐付けテスト作品', contentTypeId: 'manga', ...over },
    select: { id: true }
  });
}

/**
 * 採録行を直接作る。`price` を渡した行だけが「購入のある採録」になる
 * （POST /inbox/purchases は廃止されたので、フィクスチャは DB へ直接書く）
 */
async function createCollected(
  over: { externalId?: string; price?: number; priceRecordId?: string } = {}
) {
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId: over.externalId ?? EXTERNAL_ID,
      url: 'https://example.com/work/X0001',
      payload: JSON.stringify({ creators: [], tagNames: [] }),
      moduleVersion: 3,
      missing: JSON.stringify([]),
      collectedAt: new Date('2026-08-30T00:00:00.000Z'),
      ...(over.price !== undefined
        ? { purchasedAt: new Date(PURCHASED_AT), price: over.price, currency: 'JPY' }
        : {}),
      priceRecordId: over.priceRecordId
    },
    select: { id: true }
  });
}

const createPaid = (contentId: number, price = 1188) =>
  db.priceRecord.create({
    data: { contentId, priceType: 'paid', price, currency: 'JPY' },
    select: { id: true, price: true }
  });

beforeEach(async () => {
  await db.priceRecord.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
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

describe('POST /inbox/attach — 鍵の書き込み', () => {
  it('鍵の無い作品に (platformId, externalId) を入れる', async () => {
    const content = await createContent();

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      contentId: content.id,
      platformId,
      externalId: EXTERNAL_ID,
      urlFilled: false,
      purchase: 'none'
    });
    const after = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(after.platformId).toBe(platformId);
    expect(after.externalId).toBe(EXTERNAL_ID);
  });

  it('鍵以外は1つも書き換えない（題名の穴埋めは取り込みダイアログの仕事）', async () => {
    const content = await createContent();
    await createCollected();

    await attach({ platform: PLATFORM, externalId: EXTERNAL_ID, contentId: content.id });

    const after = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(after.title).toBe('紐付けテスト作品');
  });

  it('url は空のときだけ採録元のページで埋める', async () => {
    const content = await createContent();
    await createCollected();

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id
    });

    expect(res.body.urlFilled).toBe(true);
    const after = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(after.url).toBe('https://example.com/work/X0001');
  });

  it('url が既に入っていれば上書きしない', async () => {
    const content = await createContent({ url: 'https://mine.example.com/x' });
    await createCollected();

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id
    });

    expect(res.body.urlFilled).toBe(false);
    const after = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(after.url).toBe('https://mine.example.com/x');
  });

  it('同じ鍵で2回叩いても通る（冪等）', async () => {
    const content = await createContent();
    await attach({ platform: PLATFORM, externalId: EXTERNAL_ID, contentId: content.id });

    const again = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id
    });

    expect(again.status).toBe(200);
  });
});

describe('POST /inbox/attach — 上書きを止める', () => {
  it('既に別の鍵が入っている作品は 409（1つ目の紐付けを壊さない）', async () => {
    const content = await createContent({ platformId, externalId: 'OTHER-1' });

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id
    });

    expect(res.status).toBe(409);
    const after = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(after.externalId).toBe('OTHER-1');
  });

  it('その作品IDを別の作品が既に持っていれば 409（どの作品かを返す）', async () => {
    const owner = await createContent({ platformId, externalId: EXTERNAL_ID });
    const target = await createContent();

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: target.id
    });

    expect(res.status).toBe(409);
    expect(res.body.contentId).toBe(owner.id);
    const after = await db.content.findUniqueOrThrow({ where: { id: target.id } });
    expect(after.externalId).toBeNull();
  });

  it('存在しない作品は 404', async () => {
    const res = await attach({ platform: PLATFORM, externalId: EXTERNAL_ID, contentId: 999999 });
    expect(res.status).toBe(404);
  });

  it('未登録のプラットフォームは 400', async () => {
    const content = await createContent();
    const res = await attach({
      platform: '知らないサイト',
      externalId: EXTERNAL_ID,
      contentId: content.id
    });
    expect(res.status).toBe(400);
  });

  it('未知キーは 400（strict。adoptExistingPrice は廃止された）', async () => {
    const content = await createContent();
    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      adoptExistingPrice: true
    });
    expect(res.status).toBe(400);
  });

  it('role=user は 403', async () => {
    const content = await createContent();
    const res = await request(userApp)
      .post('/api/inbox/attach')
      .send({ platform: PLATFORM, externalId: EXTERNAL_ID, contentId: content.id });
    expect(res.status).toBe(403);
  });
});

describe('POST /inbox/attach — purchase の4値', () => {
  it('採録そのものが無ければ none', async () => {
    const content = await createContent();

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      recordPurchase: true
    });

    expect(res.body.purchase).toBe('none');
  });

  it('採録はあるが購入が無ければ none（recordPurchase: true でも印を張らない）', async () => {
    const content = await createContent();
    await createCollected();

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      recordPurchase: true
    });

    expect(res.body.purchase).toBe('none');
  });

  it('recordPurchase を付けない（既定 false）と skipped', async () => {
    const content = await createContent();
    await createCollected({ price: 1188 });

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id
    });

    expect(res.body.purchase).toBe('skipped');
    const collected = await db.collectedMetadata.findUniqueOrThrow({
      where: { platformId_externalId: { platformId, externalId: EXTERNAL_ID } }
    });
    expect(collected.priceRecordId).toBeNull();
  });

  it('paid がちょうど1件なら linked になり、priceRecordId へ印を張る', async () => {
    const content = await createContent();
    await createCollected({ price: 1188 });
    const paid = await createPaid(content.id);

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      recordPurchase: true
    });

    expect(res.body.purchase).toBe('linked');
    const collected = await db.collectedMetadata.findUniqueOrThrow({
      where: { platformId_externalId: { platformId, externalId: EXTERNAL_ID } }
    });
    expect(collected.priceRecordId).toBe(paid.id);
  });

  it('paid が0件なら unresolved で、何も書かない', async () => {
    const content = await createContent();
    await createCollected({ price: 1188 });

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      recordPurchase: true
    });

    expect(res.body.purchase).toBe('unresolved');
    const collected = await db.collectedMetadata.findUniqueOrThrow({
      where: { platformId_externalId: { platformId, externalId: EXTERNAL_ID } }
    });
    expect(collected.priceRecordId).toBeNull();
  });

  it('paid が2件以上でも unresolved で、何も書かない（どちらか決められない）', async () => {
    const content = await createContent();
    await createCollected({ price: 1188 });
    await createPaid(content.id, 1188);
    await createPaid(content.id, 1320);

    const res = await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      recordPurchase: true
    });

    expect(res.body.purchase).toBe('unresolved');
    const collected = await db.collectedMetadata.findUniqueOrThrow({
      where: { platformId_externalId: { platformId, externalId: EXTERNAL_ID } }
    });
    expect(collected.priceRecordId).toBeNull();
  });

  it('attach は金額を一切書かない（PriceRecord の件数・値が前後で変わらない）', async () => {
    const content = await createContent();
    await createCollected({ price: 1188 });
    const paid = await createPaid(content.id, 1320);

    await attach({
      platform: PLATFORM,
      externalId: EXTERNAL_ID,
      contentId: content.id,
      recordPurchase: true
    });

    expect(await db.priceRecord.count()).toBe(1);
    const after = await db.priceRecord.findUniqueOrThrow({ where: { id: paid.id } });
    // 印は張られても、手入力の金額は書き換わらない
    expect(Number(after.price)).toBe(1320);
  });
});
