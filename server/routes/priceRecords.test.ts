// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import { createPriceRecordsRouter } from './priceRecords';
import { stubAuth } from '../test/stubAuth';
import {
  buildStatsCacheKey,
  getCachedStat,
  resetStatsCacheForTest,
  statsCacheSizeForTest
} from '../helpers/stats/statsCache';

const testDbPath = path.resolve(__dirname, '../../prisma/test25.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createPriceRecordsRouter(db));

// role=user は削除も含めて 403（createRequireAdmin がパス限定で塞ぐ）
const userApp = express();
userApp.use(express.json());
userApp.use(stubAuth({ role: 'user' }));
userApp.use('/api', createPriceRecordsRouter(db));

// テスト用コンテンツID（各テストで作成・削除）
let contentId: number;

beforeEach(async () => {
  // collectedMetadata は priceRecord / platform の両方を参照するので先に消す（FK の向き）
  await db.collectedMetadata.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const publisher = await db.publisher.create({ data: { name: 'テスト出版社' } });
  const content = await db.content.create({
    data: { title: 'テストコンテンツ', contentTypeId: 'manga' }
  });
  await db.contentPurchase.create({
    data: { contentId: content.id, publisherId: publisher.id }
  });
  contentId = content.id;
});

afterEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.priceRecord.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.publisher.deleteMany();
  await db.platform.deleteMany();
});

describe('GET /api/contents/:id/price-records', () => {
  it('レコードが0件のとき空配列を返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/price-records`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('作成済みレコードを acquiredAt 降順で返す', async () => {
    await db.priceRecord.createMany({
      data: [
        {
          contentId,
          priceType: 'paid',
          price: 880,
          currency: 'JPY',
          baseCurrency: 'JPY',
          acquiredAt: new Date('2024-01-01')
        },
        {
          contentId,
          priceType: 'list',
          price: 1200,
          currency: 'JPY',
          baseCurrency: 'JPY',
          acquiredAt: new Date('2024-02-01')
        }
      ]
    });
    const res = await request(app).get(`/api/contents/${contentId}/price-records`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    // 新しい日付が先頭
    expect(res.body[0].priceType).toBe('list');
    expect(res.body[1].priceType).toBe('paid');
  });
});

describe('POST /api/contents/:id/price-records', () => {
  it('有効なデータで PriceRecord を作成できる', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY' });
    expect(res.status).toBe(201);
    expect(res.body.priceType).toBe('paid');
    expect(res.body.currency).toBe('JPY');
    expect(res.body.contentId).toBe(contentId);
  });

  it('priceType が未指定のとき 400 を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ price: 880, currency: 'JPY' });
    expect(res.status).toBe(400);
  });

  it('無効な priceType のとき 400 を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'invalid', price: 880, currency: 'JPY' });
    expect(res.status).toBe(400);
  });

  it('無効な currency コードのとき 400 を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'jpy' });
    expect(res.status).toBe(400);
  });

  it('JPY のとき baseAmount に price がセットされる', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY' });
    expect(res.status).toBe(201);
    expect(Number(res.body.baseAmount)).toBe(880);
  });

  // baseAmount を送っていないケース。レートを持たないので換算額は立てられない
  it('USD で baseAmount 未入力のとき baseAmount は null', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 9.99, currency: 'USD' });
    expect(res.status).toBe(201);
    expect(res.body.baseAmount).toBeNull();
  });

  // 非 JPY は price から換算額を導けないため、baseAmount を捨てると
  // resolveRecordAmount() が null を返し金額統計から丸ごと脱落する
  it('USD + baseAmount を送ると換算額が保存される', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 9.99, currency: 'USD', baseAmount: 1500 });
    expect(res.status).toBe(201);
    expect(Number(res.body.baseAmount)).toBe(1500);
  });

  // JPY の自動コピー（price → baseAmount）より手動入力が勝つこと。
  // 自動コピーだけ通っていると 880 が返り、body が読まれていないと分かる
  it('JPY でも手動入力の baseAmount が price より優先される', async () => {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY', baseAmount: 900 });
    expect(res.status).toBe(201);
    expect(Number(res.body.baseAmount)).toBe(900);
  });

  it('存在しないコンテンツIDのとき 404 を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/99999/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY' });
    expect(res.status).toBe(404);
  });
});

// 一括反映の「上書きモード」が使う口。**削除は作らない**（統計から支出を消す操作は別の危険で、
// 今のところ要らない）。行の id が変わらないので、採録の取り込み印（priceRecordId）が生き残る
describe('POST /api/contents/:id/price-records - 取得日の時刻', () => {
  const post = (acquiredAt?: string) =>
    request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY', acquiredAt });

  it('日付だけなら UTC 0 時の暦の日付で、時刻不明', async () => {
    const res = await post('2024-12-01');
    expect(res.status).toBe(201);
    const saved = await db.priceRecord.findUnique({ where: { id: res.body.id } });
    expect(saved?.acquiredAt.toISOString()).toBe('2024-12-01T00:00:00.000Z');
    expect(saved?.acquiredTimeKnown).toBe(false);
  });

  it('オフセット付きの日時ならその瞬間で、時刻あり（ミリ秒まで）', async () => {
    const res = await post('2024-12-01T23:30:15.123+09:00');
    expect(res.status).toBe(201);
    const saved = await db.priceRecord.findUnique({ where: { id: res.body.id } });
    expect(saved?.acquiredAt.toISOString()).toBe('2024-12-01T14:30:15.123Z');
    expect(saved?.acquiredTimeKnown).toBe(true);
  });

  // 旧フォームの形。サーバのプロセスの TZ で解釈されて日付がずれていた
  it('オフセットの無い日時は 400 で、作らない', async () => {
    const res = await post('2024-12-01 23:30');
    expect(res.status).toBe(400);
    expect(await db.priceRecord.count()).toBe(0);
  });

  it('省略すれば今の時刻で、時刻あり', async () => {
    const res = await post(undefined);
    expect(res.status).toBe(201);
    const saved = await db.priceRecord.findUnique({ where: { id: res.body.id } });
    expect(saved?.acquiredTimeKnown).toBe(true);
  });
});

describe('PATCH /api/contents/:id/price-records/:recordId', () => {
  async function seedPaid(overrides: Record<string, unknown> = {}) {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 1320, currency: 'JPY', ...overrides });
    return res.body as { id: string };
  }

  it('金額と通貨を書き換え、円換算も追随する', async () => {
    const rec = await seedPaid();
    const res = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${rec.id}`)
      .send({ price: 1188, currency: 'JPY' });

    expect(res.status).toBe(200);
    expect(Number(res.body.price)).toBe(1188);
    // JPY は price のコピー。古い 1320 が残らないこと
    expect(Number(res.body.baseAmount)).toBe(1188);
    const saved = await db.priceRecord.findUnique({ where: { id: rec.id } });
    expect(Number(saved?.price)).toBe(1188);
  });

  it('送ったキーだけ変える（省略したものは触らない）', async () => {
    const rec = await seedPaid({ note: 'セール', acquiredAt: '2026-01-25T00:00:00.000Z' });
    const res = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${rec.id}`)
      .send({ price: 1000 });

    expect(res.status).toBe(200);
    expect(res.body.note).toBe('セール');
    expect(res.body.currency).toBe('JPY');
  });

  it('購入日も指定できる（取り込み元の購入日へ揃えるため）', async () => {
    const rec = await seedPaid();
    const res = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${rec.id}`)
      .send({ acquiredAt: '2026-01-25T06:06:00.000Z' });

    expect(res.status).toBe(200);
    expect(new Date(res.body.acquiredAt as string).toISOString()).toBe('2026-01-25T06:06:00.000Z');
  });

  // priceType を変えられると paid ↔ list の意味が入れ替わり、支出の集計が静かに狂う
  it('priceType は変えられない（未知キーとして 400）', async () => {
    const rec = await seedPaid();
    const res = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${rec.id}`)
      .send({ priceType: 'list' });
    expect(res.status).toBe(400);
  });

  it('他の作品の価格記録は書き換えられない（404）', async () => {
    const rec = await seedPaid();
    const other = await db.content.create({
      data: { title: '別の作品', contentTypeId: 'manga' }
    });
    const res = await request(app)
      .patch(`/api/contents/${other.id}/price-records/${rec.id}`)
      .send({ price: 1 });
    expect(res.status).toBe(404);
  });

  it('存在しない価格記録は 404 / 不正な通貨は 400', async () => {
    const rec = await seedPaid();
    expect(
      (await request(app).patch(`/api/contents/${contentId}/price-records/zzz`).send({ price: 1 }))
        .status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/contents/${contentId}/price-records/${rec.id}`)
          .send({ currency: 'jpy!' })
      ).status
    ).toBe(400);
  });
});

// 誤登録・二重計上を直す手段が無く、今までは作品ごと消すしかなかった
// （docs/done/status_log_until_2026-12.md の既知の問題）。消すと CollectedMetadata.priceRecordId が
// SetNull で外れ、採録が「未取り込み」に戻る（事故ではなく仕様＝取り込み直せる）
describe('PATCH /api/contents/:id/price-records/:recordId - 取得日の時刻', () => {
  it('日付だけに直すと時刻不明に、日時に直すと時刻ありになる', async () => {
    const created = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY', acquiredAt: '2024-12-01T14:30:00Z' });
    const id = created.body.id as string;

    const toDate = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${id}`)
      .send({ acquiredAt: '2024-12-02' });
    expect(toDate.status).toBe(200);
    let saved = await db.priceRecord.findUnique({ where: { id } });
    expect(saved?.acquiredAt.toISOString()).toBe('2024-12-02T00:00:00.000Z');
    expect(saved?.acquiredTimeKnown).toBe(false);

    const toInstant = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${id}`)
      .send({ acquiredAt: '2024-12-02T21:00:00+09:00' });
    expect(toInstant.status).toBe(200);
    saved = await db.priceRecord.findUnique({ where: { id } });
    expect(saved?.acquiredAt.toISOString()).toBe('2024-12-02T12:00:00.000Z');
    expect(saved?.acquiredTimeKnown).toBe(true);
  });

  it('オフセットの無い日時は 400', async () => {
    const created = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 880, currency: 'JPY' });
    const res = await request(app)
      .patch(`/api/contents/${contentId}/price-records/${created.body.id}`)
      .send({ acquiredAt: '2024-12-02 21:00' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/contents/:id/price-records/:recordId', () => {
  async function seedPaid(overrides: Record<string, unknown> = {}) {
    const res = await request(app)
      .post(`/api/contents/${contentId}/price-records`)
      .send({ priceType: 'paid', price: 1320, currency: 'JPY', ...overrides });
    return res.body as { id: string };
  }

  it('自分の作品の記録を削除できる（200・DB から消える）', async () => {
    const rec = await seedPaid();
    const res = await request(app).delete(`/api/contents/${contentId}/price-records/${rec.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(await db.priceRecord.findUnique({ where: { id: rec.id } })).toBeNull();
  });

  it('他の作品の記録は消せない（404・行は残る）', async () => {
    const rec = await seedPaid();
    const other = await db.content.create({
      data: { title: '別の作品', contentTypeId: 'manga' }
    });

    const res = await request(app).delete(`/api/contents/${other.id}/price-records/${rec.id}`);

    expect(res.status).toBe(404);
    expect(await db.priceRecord.findUnique({ where: { id: rec.id } })).not.toBeNull();
  });

  it('存在しない / 非cuid の id は 404', async () => {
    const res = await request(app).delete(`/api/contents/${contentId}/price-records/zzz`);
    expect(res.status).toBe(404);
  });

  it('2回目は404（冪等にしない）', async () => {
    const rec = await seedPaid();
    await request(app).delete(`/api/contents/${contentId}/price-records/${rec.id}`);

    const res = await request(app).delete(`/api/contents/${contentId}/price-records/${rec.id}`);
    expect(res.status).toBe(404);
  });

  it('採録から取り込んだ記録を消すと collectedMetadata.priceRecordId が null になる', async () => {
    const rec = await seedPaid();
    const platform = await db.platform.create({ data: { name: '採録元サイト', type: 'purchase' } });
    const collected = await db.collectedMetadata.create({
      data: {
        platformId: platform.id,
        externalId: 'EX-1',
        url: 'https://example.com/item/EX-1',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date('2026-01-01T00:00:00Z'),
        priceRecordId: rec.id
      }
    });

    const res = await request(app).delete(`/api/contents/${contentId}/price-records/${rec.id}`);
    expect(res.status).toBe(200);

    const after = await db.collectedMetadata.findUnique({ where: { id: collected.id } });
    expect(after?.priceRecordId).toBeNull();
  });

  describe('subscriptionPlanId を持つ記録', () => {
    afterEach(async () => {
      await db.subscriptionPlan.deleteMany();
      await db.creator.deleteMany();
    });

    it('subscriptionPlanId を持つ記録も消せる', async () => {
      const author = await db.creator.create({ data: { name: 'サブスク作者' } });
      const plan = await db.subscriptionPlan.create({
        data: { name: 'プラン', tier: 1, authorId: author.id }
      });
      const rec = await seedPaid({ subscriptionPlanId: plan.id });

      const res = await request(app).delete(`/api/contents/${contentId}/price-records/${rec.id}`);

      expect(res.status).toBe(200);
      expect(await db.priceRecord.findUnique({ where: { id: rec.id } })).toBeNull();
    });
  });

  it('role=user は 403', async () => {
    const rec = await seedPaid();
    const res = await request(userApp).delete(`/api/contents/${contentId}/price-records/${rec.id}`);
    expect(res.status).toBe(403);
  });

  describe('統計キャッシュ', () => {
    afterEach(() => {
      resetStatsCacheForTest();
    });

    // ダイアログが「支出として集計されなくなる」と約束するので、削除の最後に
    // money 系のキャッシュだけを無効化する（無関係な kind は巻き込まない）ことを固定する
    it('削除後に money 系のキャッシュを無効化する', async () => {
      resetStatsCacheForTest();
      const rec = await seedPaid();
      await getCachedStat(buildStatsCacheKey('money', ['probe']), async () => 'stale-money');
      await getCachedStat(buildStatsCacheKey('library', ['probe']), async () => 'stale-library');
      expect(statsCacheSizeForTest()).toBe(2);

      const res = await request(app).delete(`/api/contents/${contentId}/price-records/${rec.id}`);
      expect(res.status).toBe(200);

      // money だけ消え、無関係な kind（library）は残る
      expect(statsCacheSizeForTest()).toBe(1);
    });
  });
});
