// @vitest-environment node
/**
 * `POST /inbox/payee-creators/remember`（採録の作者のサイト上の ID → クリエイターの対応を覚える）の結合テスト。
 * 登録関数を直接 express に載せて検証する（`index.ts` への登録とスコープは別の段）。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import request from 'supertest';
import express, { Router } from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { registerPayeeCreatorRememberRoutes } from './payeeCreatorsRemember';
import { savePlanImage } from '../../helpers/inbox/plans/planImageStore';

// プラン反映の失敗を再現する。通常は本物をそのまま通す
const reflection = vi.hoisted(() => ({ failNext: false, calls: [] as number[] }));
vi.mock('../../helpers/inbox/plans/applyPlanReflection', async (importActual) => {
  const actual =
    await importActual<typeof import('../../helpers/inbox/plans/applyPlanReflection')>();
  return {
    ...actual,
    applyPlanReflection: (...args: Parameters<typeof actual.applyPlanReflection>) => {
      reflection.calls.push(args[1]);
      if (reflection.failNext) {
        reflection.failNext = false;
        profiles.failNext = false;
        return Promise.reject(new Error('反映の失敗（テスト）'));
      }
      return actual.applyPlanReflection(...args);
    }
  };
});

// プロフィール反映の失敗を再現する（本物は throw しない関数なので、呼び出し側の保険を確かめる）
const profiles = vi.hoisted(() => ({ failNext: false }));
vi.mock('../../helpers/inbox/creatorProfiles/reflectCreatorProfiles', async (importActual) => {
  const actual =
    await importActual<
      typeof import('../../helpers/inbox/creatorProfiles/reflectCreatorProfiles')
    >();
  return {
    ...actual,
    reflectProfilesForCreator: (...args: Parameters<typeof actual.reflectProfilesForCreator>) => {
      if (profiles.failNext) {
        profiles.failNext = false;
        return Promise.reject(new Error('反映の失敗（テスト）'));
      }
      return actual.reflectProfilesForCreator(...args);
    }
  };
});

// collectedPayeeCreator / platform / creator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test200.db');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-remember-'));
let platformId = 0;
let creatorA = 0;
let creatorB = 0;

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role: 'admin' }));
  const router = Router();
  registerPayeeCreatorRememberRoutes(router, db, dataDir);
  app.use('/api', router);
  app.use(errorHandler);
  return app;
}
const app = buildApp();

const post = (body: unknown) =>
  request(app)
    .post('/api/inbox/payee-creators/remember')
    .send(body as object);
const body = (over: Record<string, unknown> = {}) => ({
  platformId,
  payeeExternalId: 'site-1',
  creatorId: creatorA,
  ...over
});
const rows = () => db.collectedPayeeCreator.findMany();

async function clearAll() {
  await db.collectedPlan.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.collectedCreatorProfile.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  reflection.failNext = false;
  reflection.calls.length = 0;
  await clearAll();
  platformId = (await db.platform.create({ data: { name: '覚えるテスト' } })).id;
  creatorA = (await db.creator.create({ data: { name: '作家A' } })).id;
  creatorB = (await db.creator.create({ data: { name: '作家B' } })).id;
});

afterAll(async () => {
  await clearAll();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /inbox/payee-creators/remember', () => {
  it('無ければ作る（created）。プランの反映をそのクリエイターで呼ぶ', async () => {
    const res = await post(body());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: 'created' });
    expect(await rows()).toMatchObject([
      { platformId, payeeExternalId: 'site-1', creatorId: creatorA }
    ]);
    expect(reflection.calls).toEqual([creatorA]);
  });

  it('覚えたら、待っていたプランが結ばれ、受け皿の画像がバナーとして写る', async () => {
    const bytes = await sharp({
      create: { width: 8, height: 4, channels: 3, background: { r: 9, g: 0, b: 0 } }
    })
      .png()
      .toBuffer();
    const saved = await savePlanImage(dataDir, platformId, 'site-1', 'plan-1', {
      bytes,
      format: 'png'
    });
    const row = await db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: 'site-1',
        creatorName: '支払先',
        planExternalId: 'plan-1',
        name: 'プラン',
        fee: 500,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date(),
        imagePath: saved.path,
        imageHash: saved.sha256
      }
    });

    expect((await post(body())).status).toBe(200);

    const after = await db.collectedPlan.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.planId).not.toBeNull();
    expect(after.bannerSourceHash).toBe(saved.sha256);
    const plan = await db.subscriptionPlan.findUniqueOrThrow({
      where: { id: after.planId as number }
    });
    expect(plan.bannerPath).toBeTruthy();
  });

  it('同じ対応は書かない（unchanged）。反映も呼ばない', async () => {
    await post(body());
    reflection.calls.length = 0;
    const before = (await rows())[0];

    const res = await post(body());

    expect(res.body).toEqual({ outcome: 'unchanged' });
    expect((await rows())[0].updatedAt).toEqual(before.updatedAt);
    expect(reflection.calls).toEqual([]);
  });

  it('違うクリエイターなら人の最新の選択で上書きする（updated）', async () => {
    await post(body());

    const res = await post(body({ creatorId: creatorB }));

    expect(res.body).toEqual({ outcome: 'updated' });
    expect(await rows()).toMatchObject([{ creatorId: creatorB }]);
    expect(reflection.calls).toContain(creatorB);
  });

  it('プランの反映が失敗しても成功を返す', async () => {
    reflection.failNext = true;

    const res = await post(body());

    expect(res.status).toBe(200);
    expect(await rows()).toHaveLength(1);
  });

  it('対応を覚えたら、受け皿のプロフィールのリンクがクリエイターへ反映される', async () => {
    await db.collectedCreatorProfile.create({
      data: {
        platformId,
        creatorExternalId: 'site-1',
        name: '作家',
        links: JSON.stringify(['https://a.example/']),
        lastSeenAt: new Date()
      }
    });

    expect((await post(body())).status).toBe(200);

    expect(await db.creatorLink.findMany({ where: { creatorId: creatorA } })).toMatchObject([
      { url: 'https://a.example/' }
    ]);
  });

  it('覚えたら、同じ人の別のサイトのアカウントにも対応が付く', async () => {
    await db.collectedCreatorProfile.create({
      data: {
        platformId,
        creatorExternalId: 'site-1',
        name: '作家A',
        lastSeenAt: new Date(),
        accounts: {
          create: { platformName: '覚えるテスト', externalId: 'site-9', basis: 'site' }
        }
      }
    });
    await post(body());
    expect(await rows()).toMatchObject([
      { payeeExternalId: 'site-1', creatorId: creatorA },
      { payeeExternalId: 'site-9', creatorId: creatorA }
    ]);
  });

  it('プロフィールの反映が失敗しても成功を返し、対応は残る', async () => {
    profiles.failNext = true;

    const res = await post(body());

    expect(res.status).toBe(200);
    expect(await rows()).toHaveLength(1);
  });

  it('存在しない platform / creator は 404 で何も書かない', async () => {
    expect((await post(body({ platformId: platformId + 999 }))).status).toBe(404);
    expect((await post(body({ creatorId: creatorB + 999 }))).status).toBe(404);
    expect(await rows()).toEqual([]);
  });

  it('strict な本文: 余計なキー・欠け・型違いは 400', async () => {
    expect((await post({ ...body(), extra: 1 })).status).toBe(400);
    expect((await post({ platformId, creatorId: creatorA })).status).toBe(400);
    expect((await post(body({ payeeExternalId: '' }))).status).toBe(400);
    expect((await post(body({ creatorId: '1' }))).status).toBe(400);
    expect(await rows()).toEqual([]);
  });
});
