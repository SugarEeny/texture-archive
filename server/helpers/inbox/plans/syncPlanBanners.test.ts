// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { savePlanImage } from './planImageStore';
import { syncPlanBanners } from './syncPlanBanners';

// platform / creator / subscriptionPlan / collectedPlan を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test207.db');

let platformId = 0;
let dataDir = '';

async function png(r: number) {
  const bytes = await sharp({
    create: { width: 8, height: 4, channels: 3, background: { r, g: 0, b: 0 } }
  })
    .png()
    .toBuffer();
  return { bytes, format: 'png' as const };
}

async function clean() {
  await db.collectedPlan.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
}

/** 受け皿の行を作る。bound=false なら未結び、withFile=false なら画像列だけ立てて実体は置かない */
async function seed(opts: {
  creatorId: number;
  extId: string;
  planExt: string;
  red: number;
  bound?: boolean;
  withFile?: boolean;
  bannerSourceHash?: string | null;
}) {
  const saved = await savePlanImage(
    dataDir,
    platformId,
    opts.extId,
    opts.planExt,
    await png(opts.red)
  );
  if (opts.withFile === false) fs.rmSync(path.join(dataDir, saved.path));
  const plan =
    opts.bound === false
      ? null
      : await db.subscriptionPlan.create({
          data: {
            authorId: opts.creatorId,
            name: `${opts.extId}-${opts.planExt}`,
            tier: 1,
            fee: 500,
            currency: 'JPY'
          }
        });
  const row = await db.collectedPlan.create({
    data: {
      platformId,
      creatorExternalId: opts.extId,
      creatorName: 'x',
      planExternalId: opts.planExt,
      name: opts.planExt,
      fee: 500,
      currency: 'JPY',
      position: 0,
      lastSeenAt: new Date(),
      imagePath: saved.path,
      imageHash: saved.sha256,
      bannerSourceHash: opts.bannerSourceHash ?? null,
      planId: plan?.id ?? null
    }
  });
  return { row, plan, sha: saved.sha256 };
}

beforeAll(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-plan-banners-'));
});
beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: 'テスト支援サイト' } })).id;
});
afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('syncPlanBanners', () => {
  it('ハッシュが違えば書き、プランの bannerPath と bannerSourceHash を更新する', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    const s = await seed({ creatorId: c.id, extId: 'c1', planExt: 'p1', red: 10 });
    const r = await syncPlanBanners(db, dataDir, { platformId, creatorExternalId: 'c1' });
    expect(r).toEqual({ written: 1, failed: 0 });
    const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { id: s.plan!.id } });
    expect(plan.bannerPath).toBeTruthy();
    const row = await db.collectedPlan.findUniqueOrThrow({ where: { id: s.row.id } });
    expect(row.bannerSourceHash).toBe(s.sha);
  });

  it('同じハッシュなら書かない（人が付け替えたバナーを残す）', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    const probe = await savePlanImage(dataDir, platformId, 'c1', 'p1', await png(20));
    const s = await seed({
      creatorId: c.id,
      extId: 'c1',
      planExt: 'p1',
      red: 20,
      bannerSourceHash: probe.sha256
    });
    const r = await syncPlanBanners(db, dataDir, { creatorId: c.id });
    expect(r).toEqual({ written: 0, failed: 0 });
    const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { id: s.plan!.id } });
    expect(plan.bannerPath).toBeNull();
  });

  it('未結びの行は書かない', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    await seed({ creatorId: c.id, extId: 'c1', planExt: 'p1', red: 30, bound: false });
    const r = await syncPlanBanners(db, dataDir, { platformId, creatorExternalId: 'c1' });
    expect(r).toEqual({ written: 0, failed: 0 });
  });

  it('実体のファイルが無ければ failed に数え、ハッシュは更新しない', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    const s = await seed({ creatorId: c.id, extId: 'c1', planExt: 'p1', red: 40, withFile: false });
    const r = await syncPlanBanners(db, dataDir, { platformId, creatorExternalId: 'c1' });
    expect(r).toEqual({ written: 0, failed: 1 });
    const row = await db.collectedPlan.findUniqueOrThrow({ where: { id: s.row.id } });
    expect(row.bannerSourceHash).toBeNull();
  });

  it('画像の無い行は対象にしない', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    const s = await seed({ creatorId: c.id, extId: 'c1', planExt: 'p1', red: 50 });
    await db.collectedPlan.update({
      where: { id: s.row.id },
      data: { imagePath: null, imageHash: null }
    });
    const r = await syncPlanBanners(db, dataDir, { creatorId: c.id });
    expect(r).toEqual({ written: 0, failed: 0 });
  });

  it('creatorId で絞ると他の作者のプランに触れない', async () => {
    const a = await db.creator.create({ data: { name: '作者A' } });
    const b = await db.creator.create({ data: { name: '作者B' } });
    const sa = await seed({ creatorId: a.id, extId: 'c1', planExt: 'p1', red: 60 });
    const sb = await seed({ creatorId: b.id, extId: 'c2', planExt: 'p1', red: 70 });
    const r = await syncPlanBanners(db, dataDir, { creatorId: a.id });
    expect(r).toEqual({ written: 1, failed: 0 });
    expect(
      (await db.subscriptionPlan.findUniqueOrThrow({ where: { id: sa.plan!.id } })).bannerPath
    ).toBeTruthy();
    expect(
      (await db.subscriptionPlan.findUniqueOrThrow({ where: { id: sb.plan!.id } })).bannerPath
    ).toBeNull();
  });

  it('支払先で絞ると他の支払先の行に触れない', async () => {
    const c = await db.creator.create({ data: { name: '作者' } });
    await seed({ creatorId: c.id, extId: 'c1', planExt: 'p1', red: 80 });
    const other = await seed({ creatorId: c.id, extId: 'c2', planExt: 'p1', red: 90 });
    await syncPlanBanners(db, dataDir, { platformId, creatorExternalId: 'c1' });
    const row = await db.collectedPlan.findUniqueOrThrow({ where: { id: other.row.id } });
    expect(row.bannerSourceHash).toBeNull();
  });
});
