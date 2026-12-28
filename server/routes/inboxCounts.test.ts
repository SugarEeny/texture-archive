// @vitest-environment node
/**
 * 取り込みの種類ごとの件数（`GET /inbox/counts`）の結合テスト。
 * 「まだ片付いていない」の数え方（見送り・消えた・結ばれたものは数えない）とスコープを固定する。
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
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import type { ApiScope } from '../helpers/apiScopes';

// 採録・決済・プラン・作品・platform を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test210.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-counts-'));

function buildApp(opts: { scopes?: ApiScope[]; role?: string } = {}) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: opts.role ?? 'admin' }));
  if (opts.scopes) {
    const scopes = opts.scopes;
    app.use('/api', (req, _res, next) => {
      req.apiKey = { id: 'k1', scopes, via: 'header' };
      next();
    });
    app.use('/api', createApiScopeGuard());
  }
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp();
const get = (from = app) => request(from).get('/api/inbox/counts');

let platformId = 0;
let seq = 0;

const addMeta = (over: Record<string, unknown> = {}) => {
  seq += 1;
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId: `m-${seq}`,
      url: `https://example.com/${seq}`,
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date(),
      missing: '[]',
      ...over
    } as never
  });
};
const addPayment = (over: Record<string, unknown> = {}) => {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `P-${seq}`,
      paidAt: new Date('2026-01-10T10:00:00+09:00'),
      paidDay: '2026-01-10',
      amount: 500,
      currency: 'JPY',
      payeeExternalId: 'payee',
      payeeName: '支払先',
      ...over
    }
  });
};
const addPlan = (over: Record<string, unknown> = {}) => {
  seq += 1;
  return db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: 'c1',
      creatorName: '作家',
      planExternalId: `p-${seq}`,
      name: `プラン${seq}`,
      fee: 500,
      currency: 'JPY',
      position: seq,
      lastSeenAt: new Date(),
      ...over
    } as never
  });
};

async function clean() {
  await db.collectedMetadata.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.collectedPlan.deleteMany();
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedPublisherProfile.deleteMany();
  await db.collectedSitePublisher.deleteMany();
  await db.publisher.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const addProfile = (over: Record<string, unknown> = {}) => {
  seq += 1;
  return db.collectedCreatorProfile.create({
    data: {
      platformId,
      creatorExternalId: `pf-${seq}`,
      name: 'プロフィール',
      lastSeenAt: new Date(),
      ...over
    } as never
  });
};

describe('GET /api/inbox/counts', () => {
  it('何も無ければ metadata / creators / publishers とも 0', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ metadata: 0, creators: 0, publishers: 0 });
  });

  it('作品に結ばれた採録は数えない（metadata）', async () => {
    const linked = await addMeta();
    await addMeta();
    await db.content.create({
      data: {
        title: '作品',
        contentTypeId: 'manga',
        platformId,
        externalId: linked.externalId
      }
    });
    expect((await get()).body.metadata).toBe(1);
  });

  it('契約に結ばれた決済と見送った決済は数えず、同じ支払先は 1 人（creators）', async () => {
    const contract = await db.subscriptionContract.create({
      data: {
        platformId,
        amount: 500,
        currency: 'JPY',
        cycle: 'monthly',
        startedAt: new Date('2026-01-10T00:00:00.000Z')
      } as never
    });
    await addPayment({ payeeExternalId: 'a' });
    await addPayment({ payeeExternalId: 'a' });
    await addPayment({ payeeExternalId: 'b', contractId: contract.id });
    await addPayment({ payeeExternalId: 'c', skippedAt: new Date() });
    expect((await get()).body.creators).toBe(1);
  });

  it('マスタに結ばれたプランと一覧から消えたプランは数えない（creators）', async () => {
    const creator = await db.creator.create({ data: { name: '作者' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: '結ばれた', tier: 1, authorId: creator.id }
    });
    await addPlan({ creatorExternalId: 'x' });
    await addPlan({ creatorExternalId: 'y', planId: plan.id });
    await addPlan({ creatorExternalId: 'z', goneAt: new Date() });
    expect((await get()).body.creators).toBe(1);
  });

  it('決済・プラン・プロフィールが同じ人なら 1 人にまとまる', async () => {
    await addPayment({ payeeExternalId: 'same' });
    await addPlan({ creatorExternalId: 'same' });
    await addProfile({ creatorExternalId: 'same' });
    await addProfile({ creatorExternalId: 'other' });
    expect((await get()).body.creators).toBe(2);
  });

  it('プロフィールを覚えた対応どおりに反映済みなら数えない', async () => {
    const creator = await db.creator.create({ data: { name: '作者' } });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'done', creatorId: creator.id }
    });
    await addProfile({ creatorExternalId: 'done', reflectedCreatorId: creator.id });
    expect((await get()).body.creators).toBe(0);
  });
});

describe('GET /api/inbox/counts の publishers', () => {
  const addPublisherProfile = (externalId: string) =>
    db.collectedPublisherProfile.create({
      data: {
        platformId,
        publisherExternalId: externalId,
        name: externalId,
        lastSeenAt: new Date()
      }
    });

  it('対応の無いプロフィールだけ数える', async () => {
    await addPublisherProfile('a');
    await addPublisherProfile('b');
    expect((await get()).body.publishers).toBe(2);
  });

  it('対応を覚えたら減る', async () => {
    const pub = await db.publisher.create({ data: { name: '出版社' } });
    await addPublisherProfile('a');
    await addPublisherProfile('b');
    await db.collectedSitePublisher.create({
      data: { platformId, publisherExternalId: 'a', publisherId: pub.id }
    });
    expect((await get()).body.publishers).toBe(1);
  });
});

describe('スコープ', () => {
  it('money:read のキーは 200、inbox:write だけのキーは 403', async () => {
    expect((await get(buildApp({ scopes: ['money:read'] }))).status).toBe(200);
    expect((await get(buildApp({ scopes: ['inbox:write'] }))).status).toBe(403);
  });

  it('admin 以外の Cookie セッションは 403', async () => {
    expect((await get(buildApp({ role: 'user' }))).status).toBe(403);
  });
});
