// @vitest-environment node
/**
 * クリエイター単位の削除口（`POST /inbox/creators/delete`、`creatorsDelete.ts`）の結合テスト。
 * 消すのは鍵（platformId + externalId）のプランとプロフィールだけで、決済・対応表・マスタは残ることを見る。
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
import { saveProfileImage } from '../helpers/inbox/creatorProfiles/profileImageStore';
import { savePlanImage } from '../helpers/inbox/plans/planImageStore';
import type { CreatorInboxItem } from '../helpers/inbox/creators/creatorInboxDtoTypes';

// platform / creator / collected* を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test222.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-creators-delete-'));

function buildApp(role: string) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp('admin');
const userApp = buildApp('user');
const del = (body: unknown, from = app) =>
  request(from)
    .post('/api/inbox/creators/delete')
    .send(body as object);
const key = (externalId: string, pid = platformId) => ({ platformId: pid, externalId });

let platformId = 0;
let seq = 0;

function addPlan(externalId: string, over: Record<string, unknown> = {}, pid = platformId) {
  seq += 1;
  return db.collectedPlan.create({
    data: {
      platformId: pid,
      creatorExternalId: externalId,
      creatorName: `プラン名-${externalId}`,
      planExternalId: `p-${seq}`,
      name: `プラン${seq}`,
      fee: 500,
      currency: 'JPY',
      position: seq,
      lastSeenAt: new Date('2026-10-01T00:00:00Z'),
      ...over
    } as never
  });
}

function addPayment(externalId: string) {
  seq += 1;
  return db.collectedPayment.create({
    data: {
      platformId,
      paymentId: `P-${seq}`,
      paidAt: new Date('2026-03-01T10:00:00+09:00'),
      paidDay: '2026-03-01',
      amount: 500,
      currency: 'JPY',
      payeeExternalId: externalId,
      payeeName: `決済名-${externalId}`
    } as never
  });
}

function addProfile(externalId: string, over: Record<string, unknown> = {}, pid = platformId) {
  return db.collectedCreatorProfile.create({
    data: {
      platformId: pid,
      creatorExternalId: externalId,
      name: `プロフィール名-${externalId}`,
      lastSeenAt: new Date('2026-10-02T00:00:00Z'),
      ...over
    } as never
  });
}

const PNG = { bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 7]), format: 'png' as const };
const dirOf = (rel: string) => path.dirname(path.join(dataDir, rel));

async function clean() {
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/inbox/creators/delete', () => {
  it('プランとプロフィールが消え、決済は残る（件数を返す）', async () => {
    await addPlan('c1');
    await addPlan('c1');
    await addProfile('c1');
    await addPayment('c1');
    const res = await del(key('c1'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ plans: 2, profiles: 1 });
    expect(await db.collectedPlan.count()).toBe(0);
    expect(await db.collectedCreatorProfile.count()).toBe(0);
    expect(await db.collectedPayment.count()).toBe(1);
  });

  it('同じ platform の別 externalId・別 platform の同じ externalId は残る', async () => {
    const other = (await db.platform.create({ data: { name: '別サイト' } })).id;
    await addPlan('c1');
    await addProfile('c1');
    await addPlan('c2');
    await addProfile('c2');
    await addPlan('c1', {}, other);
    await addProfile('c1', {}, other);
    await del(key('c1'));
    expect(await db.collectedPlan.count()).toBe(2);
    expect(await db.collectedCreatorProfile.count()).toBe(2);
    expect(await db.collectedPlan.count({ where: { creatorExternalId: 'c2' } })).toBe(1);
    expect(await db.collectedPlan.count({ where: { platformId: other } })).toBe(1);
  });

  it('プロフィールだけの人でも消せる（plans は 0）', async () => {
    await addProfile('c1');
    const res = await del(key('c1'));
    expect(res.body).toEqual({ plans: 0, profiles: 1 });
  });

  it('結んだ CollectedPlan を消しても SubscriptionPlan は変わらない', async () => {
    const creator = await db.creator.create({ data: { name: '作者' } });
    const sub = await db.subscriptionPlan.create({
      data: { name: '手動の名前', tier: 1, authorId: creator.id, bannerPath: 'banners/b-1.png' }
    });
    await addPlan('c1', { planId: sub.id });
    await del(key('c1'));
    const after = await db.subscriptionPlan.findUnique({ where: { id: sub.id } });
    expect(after?.name).toBe('手動の名前');
    expect(after?.bannerPath).toBe('banners/b-1.png');
  });

  it('Creator のアイコン・カバー・リンクと CollectedPayeeCreator が残る', async () => {
    const creator = await db.creator.create({
      data: {
        name: '作者',
        iconPath: 'creators/i.png',
        coverPath: 'creator-covers/c.png',
        links: { create: { url: 'https://example.com/x' } }
      }
    });
    await db.collectedPayeeCreator.create({
      data: { platformId, payeeExternalId: 'c1', creatorId: creator.id }
    });
    await addProfile('c1', { reflectedCreatorId: creator.id });
    await del(key('c1'));
    const after = await db.creator.findUnique({
      where: { id: creator.id },
      include: { links: true }
    });
    expect(after?.iconPath).toBe('creators/i.png');
    expect(after?.coverPath).toBe('creator-covers/c.png');
    expect(after?.links).toHaveLength(1);
    expect(await db.collectedPayeeCreator.count()).toBe(1);
  });

  it('プランとプロフィールの画像ディレクトリが消え、他の鍵のは残る', async () => {
    const pf = await saveProfileImage(dataDir, platformId, 'c1', 'icon', PNG);
    const pl = await savePlanImage(dataDir, platformId, 'c1', 'p-x', PNG);
    const pf2 = await saveProfileImage(dataDir, platformId, 'c2', 'icon', PNG);
    const pl2 = await savePlanImage(dataDir, platformId, 'c2', 'p-x', PNG);
    await addPlan('c1', { imagePath: pl.path });
    await addProfile('c1', { iconPath: pf.path });
    await del(key('c1'));
    expect(fs.existsSync(dirOf(pf.path))).toBe(false);
    expect(fs.existsSync(dirOf(pl.path))).toBe(false);
    expect(fs.existsSync(dirOf(pf2.path))).toBe(true);
    expect(fs.existsSync(dirOf(pl2.path))).toBe(true);
  });

  it('消すものが無ければ 404（決済だけの人も）', async () => {
    expect((await del(key('nobody'))).status).toBe(404);
    await addPayment('c1');
    expect((await del(key('c1'))).status).toBe(404);
    expect(await db.collectedPayment.count()).toBe(1);
  });

  it('ボディ不正は 400', async () => {
    expect((await del({})).status).toBe(400);
    expect((await del({ platformId: 'x', externalId: 'c1' })).status).toBe(400);
    expect((await del({ platformId, externalId: '' })).status).toBe(400);
    expect((await del({ ...key('c1'), creatorId: 1 })).status).toBe(400);
  });

  it('role=user は 403 で行は残る', async () => {
    await addPlan('c1');
    expect((await del(key('c1'), userApp)).status).toBe(403);
    expect(await db.collectedPlan.count()).toBe(1);
  });

  it('削除後の一覧: 決済がある人は残り、無い人は消える', async () => {
    await addPlan('with-pay');
    await addPayment('with-pay');
    await addPlan('no-pay');
    await del(key('with-pay'));
    await del(key('no-pay'));
    const items: CreatorInboxItem[] = (await request(app).get('/api/inbox/creators')).body.items;
    expect(items.map((i) => i.externalId)).toEqual(['with-pay']);
  });

  it('GET /inbox/counts の creators が減る', async () => {
    await addPlan('c1');
    await addPlan('c2');
    const before = (await request(app).get('/api/inbox/counts')).body.creators;
    expect(before).toBe(2);
    await del(key('c1'));
    expect((await request(app).get('/api/inbox/counts')).body.creators).toBe(1);
  });
});
