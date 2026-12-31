// @vitest-environment node
/**
 * プランの確定（`POST /inbox/plans/confirm`）の結合テスト。
 * 一覧は `GET /inbox/creators`（inboxCreators.test.ts）が持つ。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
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
import { savePlanImage } from '../helpers/inbox/plans/planImageStore';
import sharp from 'sharp';

// プラン反映の失敗を再現する（本物は DB の障害でしか落ちない）。通常は本物をそのまま通す
const reflection = vi.hoisted(() => ({ failNext: false }));
vi.mock('../helpers/inbox/plans/applyPlanReflection', async (importActual) => {
  const actual = await importActual<typeof import('../helpers/inbox/plans/applyPlanReflection')>();
  return {
    ...actual,
    applyPlanReflection: (...args: Parameters<typeof actual.applyPlanReflection>) => {
      if (reflection.failNext) {
        reflection.failNext = false;
        return Promise.reject(new Error('反映の失敗（テスト）'));
      }
      return actual.applyPlanReflection(...args);
    }
  };
});

// platform / creator / collectedPlan / collectedPayeeCreator を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test208.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-plan-creators-'));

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

let platformId = 0;
let seq = 0;

function addPlan(over: Record<string, unknown> = {}) {
  seq += 1;
  return db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: 'site-1',
      creatorName: '支払先A',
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

async function clean() {
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  reflection.failNext = false;
  await clean();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('POST /api/inbox/plans/confirm', () => {
  let creatorId = 0;
  beforeEach(async () => {
    creatorId = (await db.creator.create({ data: { name: '作家A' } })).id;
  });
  const post = (body: unknown, from = app) =>
    request(from)
      .post('/api/inbox/plans/confirm')
      .send(body as object);
  const body = (over: Record<string, unknown> = {}) => ({
    platformId,
    creatorExternalId: 'site-1',
    creatorId,
    ...over
  });

  it('対応表に覚え、待っていたプランが全部結ばれ、受け皿の画像がバナーとして写る', async () => {
    const png = await sharp({
      create: { width: 8, height: 4, channels: 3, background: { r: 9, g: 0, b: 0 } }
    })
      .png()
      .toBuffer();
    const saved = await savePlanImage(dataDir, platformId, 'site-1', 'img-plan', {
      bytes: png,
      format: 'png'
    });
    await addPlan({
      name: '標準',
      planExternalId: 'img-plan',
      imagePath: saved.path,
      imageHash: saved.sha256
    });
    await addPlan({ name: '上位', fee: 900 });
    await addPlan({ name: '消えた', goneAt: new Date() });

    const res = await post(body());

    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('created');
    expect(res.body.plans).toMatchObject({ created: 3, conflicts: [] });
    expect(res.body.banners).toEqual({ written: 1, failed: 0 });
    expect(await db.collectedPayeeCreator.count()).toBe(1);
    const rows = await db.collectedPlan.findMany({ include: { plan: true } });
    expect(rows.every((r) => r.planId !== null)).toBe(true);
    expect(rows.find((r) => r.name === '標準')?.plan?.bannerPath).toBeTruthy();
    // 消えた行は廃止済みで登録される
    expect(rows.find((r) => r.name === '消えた')?.plan?.archivedAt).not.toBeNull();
  });

  it('同じ人の別のサイトのアカウントにも、対応が付く', async () => {
    await addPlan({ name: '標準' });
    await db.collectedCreatorProfile.create({
      data: {
        platformId,
        creatorExternalId: 'site-1',
        name: '作家A',
        lastSeenAt: new Date(),
        accounts: {
          create: { platformName: 'テスト支援サイト', externalId: 'site-9', basis: 'site' }
        }
      }
    });
    expect((await post(body())).status).toBe(200);
    expect(await db.collectedPayeeCreator.count({ where: { payeeExternalId: 'site-9' } })).toBe(1);
  });

  it('同じ対応でも反映をやり直す（新しく届いた行が結ばれる）', async () => {
    await addPlan({ name: '最初' });
    expect((await post(body())).body.outcome).toBe('created');
    await addPlan({ name: '後から届いた' });

    const res = await post(body());

    expect(res.body.outcome).toBe('unchanged');
    expect(res.body.plans.created).toBe(1);
    expect((await db.collectedPlan.findMany()).every((r) => r.planId !== null)).toBe(true);
  });

  it('別のクリエイターを選び直せば updated', async () => {
    await addPlan();
    await post(body());
    const other = await db.creator.create({ data: { name: '作家B' } });

    const res = await post(body({ creatorId: other.id }));

    expect(res.body.outcome).toBe('updated');
    expect((await db.collectedPayeeCreator.findFirstOrThrow()).creatorId).toBe(other.id);
  });

  it('名前の衝突は結ばずに conflicts で返す（確定は成功）', async () => {
    await addPlan({ name: '同じ名前' });
    await addPlan({ name: '同じ名前' });

    const res = await post(body());

    expect(res.status).toBe(200);
    expect(res.body.plans.conflicts).toHaveLength(1);
    expect(res.body.plans.created).toBe(1);
  });

  it('反映が失敗したらエラーで返し、対応表も残さない', async () => {
    await addPlan();
    reflection.failNext = true;

    const res = await post(body());

    expect(res.status).toBe(500);
    expect(await db.collectedPayeeCreator.count()).toBe(0);
    expect((await db.collectedPlan.findFirstOrThrow()).planId).toBeNull();
  });

  it('platform・creator が無い、届いたプランが 0 件は 404 で何も書かない', async () => {
    await addPlan();
    expect((await post(body({ platformId: 987654 }))).status).toBe(404);
    expect((await post(body({ creatorId: 987654 }))).status).toBe(404);
    expect((await post(body({ creatorExternalId: 'nobody' }))).status).toBe(404);
    expect(await db.collectedPayeeCreator.count()).toBe(0);
  });

  it('strict な本文: 余計なキー・欠け・型違いは 400', async () => {
    await addPlan();
    expect((await post(body({ extra: 1 }))).status).toBe(400);
    expect((await post({ platformId, creatorId })).status).toBe(400);
    expect((await post(body({ creatorId: '1' }))).status).toBe(400);
  });

  it('master:write のキーは 200、inbox:write だけのキーは 403、admin 以外の Cookie も 403', async () => {
    await addPlan();
    expect((await post(body(), buildApp({ scopes: ['inbox:write'] }))).status).toBe(403);
    expect((await post(body(), buildApp({ role: 'user' }))).status).toBe(403);
    expect((await post(body(), buildApp({ scopes: ['master:write'] }))).status).toBe(200);
  });
});
