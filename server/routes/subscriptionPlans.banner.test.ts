// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createTestDb } from '../test/createTestApp';
import { createSubscriptionPlansRouter } from './subscriptionPlans';
import { createMediaRouter } from './media';
import { errorHandler } from '../middleware/errorHandler';

// プランを丸ごと `deleteMany` するため専用 numbered DB を使う（共有 test.db だと並列で他ファイルを巻き込む）
const db = createTestDb('test182.db');

const CREATOR_NAME = '__subplan_banner_creator__';

let dataDir: string;
let app: express.Express;
let planId: number;

// テスト用画像はコードで生成する（バイナリのフィクスチャをリポジトリに置かない）
const makePng = (width: number, height: number, red = 200) =>
  sharp({ create: { width, height, channels: 3, background: { r: red, g: 30, b: 30 } } })
    .png()
    .toBuffer();

const planDir = (id = planId) => path.join(dataDir, 'subscription-plans', String(id));
const exists = (p: string) =>
  fs.promises.access(p).then(
    () => true,
    () => false
  );
const postBanner = (id: number | string, body: Buffer, type = 'image/png') =>
  request(app).post(`/api/subscription-plans/${id}/banner`).set('Content-Type', type).send(body);
const bannerPathInDb = async (id = planId) =>
  (await db.subscriptionPlan.findUnique({ where: { id } }))?.bannerPath;

beforeEach(async () => {
  dataDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ta-plan-banner-'));
  app = express();
  app.use(express.json());
  app.use('/api', createSubscriptionPlansRouter(db, dataDir));
  app.use('/api', createMediaRouter(db, dataDir));
  app.use(errorHandler);

  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany({ where: { name: CREATOR_NAME } });
  const creator = await db.creator.create({ data: { name: CREATOR_NAME } });
  const plan = await db.subscriptionPlan.create({
    data: { name: 'バナー付きプラン', tier: 1, authorId: creator.id }
  });
  planId = plan.id;
});

afterEach(async () => {
  vi.restoreAllMocks();
  // 作者 FK が Restrict なのでプラン → 作者の順で消す（契約もプランを Restrict で掴む）
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany({ where: { name: CREATOR_NAME } });
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

describe('POST /api/subscription-plans/:id/banner', () => {
  it('png を登録すると bannerPath が入り、ファイルが保存される', async () => {
    const png = await makePng(1200, 300);
    const res = await postBanner(planId, png);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(planId);
    expect(res.body.bannerPath).toMatch(
      new RegExp(`^subscription-plans/${planId}/banner-[0-9a-f]{12}\\.png$`)
    );
    expect(await bannerPathInDb()).toBe(res.body.bannerPath);
    const saved = await fs.promises.readFile(path.join(dataDir, res.body.bannerPath));
    expect(saved.equals(png)).toBe(true);
  });

  it('別の画像で差し替えるとパスが変わり、古いファイルが消える', async () => {
    const first = await postBanner(planId, await makePng(800, 200, 200));
    const second = await postBanner(planId, await makePng(800, 200, 40));

    expect(second.status).toBe(200);
    expect(second.body.bannerPath).not.toBe(first.body.bannerPath);
    expect(await exists(path.join(dataDir, first.body.bannerPath))).toBe(false);
    expect(await fs.promises.readdir(planDir())).toEqual([path.basename(second.body.bannerPath)]);
    expect(await bannerPathInDb()).toBe(second.body.bannerPath);
  });

  it('同じ画像を登録し直しても消えない（同名のファイルを keep で守る）', async () => {
    const png = await makePng(800, 200);
    const first = await postBanner(planId, png);
    const again = await postBanner(planId, png);

    expect(again.body.bannerPath).toBe(first.body.bannerPath);
    expect(await exists(path.join(dataDir, again.body.bannerPath))).toBe(true);
  });

  it('SVG は 400 で、DB もファイルも変えない', async () => {
    const before = await postBanner(planId, await makePng(400, 100));
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 2"/>');
    const res = await postBanner(planId, svg, 'image/svg+xml');

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('SVG');
    expect(await bannerPathInDb()).toBe(before.body.bannerPath);
    expect(await exists(path.join(dataDir, before.body.bannerPath))).toBe(true);
  });

  it('形式を判定できない本文は 400 で、DB は null のまま', async () => {
    const res = await postBanner(planId, Buffer.from('fake image'), 'application/octet-stream');
    expect(res.status).toBe(400);
    expect(await bannerPathInDb()).toBeNull();
  });

  it('空の本文は 400（express.raw は空のとき {} を渡す）', async () => {
    const res = await postBanner(planId, Buffer.alloc(0));
    expect(res.status).toBe(400);
    expect(await bannerPathInDb()).toBeNull();
  });

  it('存在しないプランは 404、ファイルも作らない', async () => {
    const res = await postBanner(planId + 9999, await makePng(400, 100));
    expect(res.status).toBe(404);
    expect(await exists(path.join(dataDir, 'subscription-plans'))).toBe(false);
  });

  it('id が整数でなければ 404', async () => {
    const res = await postBanner('abc', await makePng(400, 100));
    expect(res.status).toBe(404);
  });

  it('DB 更新に失敗したときは古いファイルを残す（新ファイル → DB 更新 → 古いファイル削除の順）', async () => {
    const first = await postBanner(planId, await makePng(800, 200, 200));
    vi.spyOn(db.subscriptionPlan, 'update').mockRejectedValueOnce(new Error('db down'));
    const res = await postBanner(planId, await makePng(800, 200, 40));

    expect(res.status).toBe(500);
    // DB はまだ古いファイルを指しているので、指す先が消えてはいけない
    expect(await bannerPathInDb()).toBe(first.body.bannerPath);
    expect(await exists(path.join(dataDir, first.body.bannerPath))).toBe(true);
  });
});

describe('DELETE /api/subscription-plans/:id/banner', () => {
  it('bannerPath を null に戻し、ファイル（ディレクトリごと）を消す', async () => {
    await postBanner(planId, await makePng(800, 200));
    const res = await request(app).delete(`/api/subscription-plans/${planId}/banner`);

    expect(res.status).toBe(200);
    expect(res.body.bannerPath).toBeNull();
    expect(await bannerPathInDb()).toBeNull();
    expect(await exists(planDir())).toBe(false);
  });

  it('バナー未設定でも 200', async () => {
    const res = await request(app).delete(`/api/subscription-plans/${planId}/banner`);
    expect(res.status).toBe(200);
    expect(res.body.bannerPath).toBeNull();
  });

  it('存在しないプラン / 整数でない id は 404', async () => {
    const missing = await request(app).delete(`/api/subscription-plans/${planId + 9999}/banner`);
    expect(missing.status).toBe(404);
    const invalid = await request(app).delete('/api/subscription-plans/abc/banner');
    expect(invalid.status).toBe(404);
  });
});

describe('プランの削除・更新・一覧とバナー', () => {
  it('プランを削除するとバナーのディレクトリも消える', async () => {
    await postBanner(planId, await makePng(800, 200));
    expect(await exists(planDir())).toBe(true);

    const res = await request(app).delete(`/api/subscription-plans/${planId}`);
    expect(res.status).toBe(200);
    expect(await exists(planDir())).toBe(false);
  });

  it('使用中で削除できなかったときはバナーを消さない', async () => {
    await postBanner(planId, await makePng(800, 200));
    // 契約もプランを Restrict で掴むので、1 件あれば削除は 409 になる
    await db.subscriptionContract.create({
      data: { planId, amount: 500, cycle: 'monthly', startedAt: new Date('2026-01-01') }
    });
    try {
      const res = await request(app).delete(`/api/subscription-plans/${planId}`);
      expect(res.status).toBe(409);
      expect(await exists(planDir())).toBe(true);
    } finally {
      await db.subscriptionContract.deleteMany({ where: { planId } });
    }
  });

  it('一覧に bannerPath が載る（未設定は null）', async () => {
    const before = await request(app).get('/api/subscription-plans');
    expect(before.body[0].bannerPath).toBeNull();

    const posted = await postBanner(planId, await makePng(800, 200));
    const after = await request(app).get('/api/subscription-plans');
    expect(after.body[0].bannerPath).toBe(posted.body.bannerPath);
  });

  it('PUT に bannerPath を送っても無視する（登録は専用エンドポイントだけ）', async () => {
    const res = await request(app)
      .put(`/api/subscription-plans/${planId}`)
      .send({ name: '改名', bannerPath: 'subscription-plans/1/banner-000000000000.png' });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('改名');
    expect(res.body.bannerPath).toBeNull();
    expect(await bannerPathInDb()).toBeNull();
  });
});

describe('GET /api/media/subscription-plans/:id/banner', () => {
  it('保存したバナーを拡張子に応じた Content-Type で返す', async () => {
    const png = await makePng(800, 200);
    await postBanner(planId, png);
    const res = await request(app).get(`/api/media/subscription-plans/${planId}/banner`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect((res.body as Buffer).equals(png)).toBe(true);
  });

  it('キャッシュ回避用のクエリ（?v=）は無視する', async () => {
    await postBanner(planId, await makePng(800, 200));
    const res = await request(app).get(`/api/media/subscription-plans/${planId}/banner?v=abc123`);
    expect(res.status).toBe(200);
  });

  it('bannerPath が null なら 404', async () => {
    const res = await request(app).get(`/api/media/subscription-plans/${planId}/banner`);
    expect(res.status).toBe(404);
  });

  it('DB にあってもファイルが無ければ 404', async () => {
    const posted = await postBanner(planId, await makePng(800, 200));
    await fs.promises.rm(path.join(dataDir, posted.body.bannerPath));
    const res = await request(app).get(`/api/media/subscription-plans/${planId}/banner`);
    expect(res.status).toBe(404);
  });

  it('存在しないプラン / 整数でない id は 404', async () => {
    const missing = await request(app).get(`/api/media/subscription-plans/${planId + 9999}/banner`);
    expect(missing.status).toBe(404);
    const invalid = await request(app).get('/api/media/subscription-plans/abc/banner');
    expect(invalid.status).toBe(404);
  });

  it('bannerPath が data ディレクトリの外を指していたら 400（DB を書き換えられても外へ出さない）', async () => {
    await db.subscriptionPlan.update({
      where: { id: planId },
      data: { bannerPath: '../outside.png' }
    });
    const res = await request(app).get(`/api/media/subscription-plans/${planId}/banner`);
    expect(res.status).toBe(400);
  });
});
