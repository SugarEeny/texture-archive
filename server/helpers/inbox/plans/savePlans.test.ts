// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../../test/createTestApp';
import { HttpError } from '../../HttpError';
import { toAmount } from '../../stats/moneyAmount';
import { writePlanBanners } from './planBanners';
import { plansEnvelopeSchema, type PlansEnvelope } from './plansSchema';
import { savePlans } from './savePlans';

// platform / creator / subscriptionPlan / collectedPlan を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test198.db');

const PLATFORM = 'テスト支援サイト';
let platformId = 0;
let creatorId = 0;
let dataDir = '';

/** 色ごとに中身（= sha256）が変わる小さな PNG を base64 で作る */
async function png(r: number): Promise<string> {
  const buf = await sharp({
    create: { width: 8, height: 4, channels: 3, background: { r, g: 0, b: 0 } }
  })
    .png()
    .toBuffer();
  return buf.toString('base64');
}

function envelope(
  plans: Record<string, unknown>[] = [{}],
  creatorExternalId = 'c1'
): PlansEnvelope {
  return plansEnvelopeSchema.parse({
    platform: PLATFORM,
    creator: { externalId: creatorExternalId, name: '支払先A' },
    plans: plans.map((p, i) => ({
      externalId: `plan-${i + 1}`,
      name: `プラン${i + 1}`,
      fee: 500 * (i + 1),
      currency: 'JPY',
      ...p
    }))
  });
}

const save = (e: PlansEnvelope, dir = dataDir) => savePlans(db, dir, e);
const rows = () =>
  db.collectedPlan.findMany({ where: { platformId }, orderBy: { planExternalId: 'asc' } });
const mapCreator = () =>
  db.collectedPayeeCreator.create({ data: { platformId, payeeExternalId: 'c1', creatorId } });
const plansOf = async () =>
  (
    await db.subscriptionPlan.findMany({
      where: { authorId: creatorId },
      select: { id: true, name: true, fee: true, currency: true, bannerPath: true },
      orderBy: { id: 'asc' }
    })
  ).map((p) => ({ ...p, fee: toAmount(p.fee) }));

async function clean() {
  await db.collectedPlan.deleteMany();
  await db.collectedPayeeCreator.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.platform.deleteMany();
  await db.creator.deleteMany();
}

beforeAll(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'save-plans-'));
});

beforeEach(async () => {
  await clean();
  platformId = (await db.platform.create({ data: { name: PLATFORM } })).id;
  creatorId = (await db.creator.create({ data: { name: '作者' } })).id;
});

afterAll(async () => {
  await clean();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('savePlans: 受け皿', () => {
  it('対応が無ければ受け皿に溜めて待つ（プランは作らない）', async () => {
    const r = await save(envelope([{}, { description: '説明', adult: true, supporting: true }]));
    expect(r).toMatchObject({
      received: 2,
      created: 2,
      updated: 0,
      unchanged: 0,
      gone: 0,
      creatorId: null,
      plans: null,
      banners: { written: 0, failed: 0 }
    });
    const [a, b] = await rows();
    expect(a).toMatchObject({ position: 0, planId: null, adult: null, supporting: false });
    expect(b).toMatchObject({ position: 1, description: '説明', adult: true, supporting: true });
    expect(await plansOf()).toEqual([]);
  });

  it('platformType が送られれば、その種別で仮登録する', async () => {
    await save({ ...envelope(), platform: '種別つきサイト', platformType: 'social_media' });
    const p = await db.platform.findUniqueOrThrow({ where: { name: '種別つきサイト' } });
    expect(p).toMatchObject({ provisional: true, type: 'social_media' });
  });

  it('同じ投函の 2 回目はすべて unchanged', async () => {
    const e = envelope([{}, {}]);
    await save(e);
    expect(await save(e)).toMatchObject({ created: 0, updated: 0, unchanged: 2, gone: 0 });
  });

  it('一覧から消えたら gone、再び現れたら updated で goneAt を戻す', async () => {
    await save(envelope([{}, {}]));
    const r = await save(envelope([{}]));
    expect(r).toMatchObject({ unchanged: 1, gone: 1 });
    const gone = (await rows())[1];
    expect(gone.goneAt).not.toBeNull();
    // 消えた時刻は初めて消えたときのまま（次の投函で動かさない）
    await save(envelope([{}]));
    expect((await rows())[1].goneAt).toEqual(gone.goneAt);

    expect(await save(envelope([{}, {}]))).toMatchObject({ updated: 1, unchanged: 1 });
    expect((await rows())[1].goneAt).toBeNull();
  });

  it('別のクリエイターの行や別のプラットフォームには触れない', async () => {
    await save(envelope([{}], 'c-other'));
    await save(envelope([{}]));
    expect((await rows()).filter((r) => r.creatorExternalId === 'c-other')).toHaveLength(1);
    expect(await save(envelope([{}], 'c-other'))).toMatchObject({ unchanged: 1, gone: 0 });
  });
});

describe('savePlans: 反映', () => {
  it('対応があればプランへ反映し、月額と creatorId を返す', async () => {
    await mapCreator();
    const r = await save(envelope([{ fee: 300 }, { fee: 900 }]));
    expect(r.creatorId).toBe(creatorId);
    expect(r.plans).toMatchObject({ created: 2, updated: 0, bound: 0 });
    expect((await plansOf()).map((p) => [p.name, p.fee, p.currency])).toEqual([
      ['プラン1', 300, 'JPY'],
      ['プラン2', 900, 'JPY']
    ]);
    expect((await rows()).every((x) => x.planId !== null)).toBe(true);
  });

  it('小数の月額（3.5 USD）を number で読み出せ、同じ内容の再投函は変更なし', async () => {
    await mapCreator();
    const e = envelope([{ currency: 'USD' }]);
    // 投函スキーマの整数制約は別コミットで外す。ここでは保存層だけを確かめる
    e.plans[0].fee = 3.5;
    await save(e);
    expect((await plansOf()).map((p) => [p.fee, p.currency])).toEqual([[3.5, 'USD']]);
    const r = await save(e);
    expect(r.unchanged).toBe(1);
    expect(r.plans).toMatchObject({ created: 0, updated: 0, bound: 0 });
    expect((await rows())[0].fee.toNumber()).toBe(3.5);
  });

  it('同じ投函の 2 回目はマスタへの操作が 0', async () => {
    await mapCreator();
    const e = envelope([{}, {}]);
    await save(e);
    const r = await save(e);
    expect(r.plans).toMatchObject({ created: 0, updated: 0, bound: 0 });
    expect(r.unchanged).toBe(2);
  });

  it('サイトの値上げをプランへ上書きし、消えたプランは廃止する', async () => {
    await mapCreator();
    await save(envelope([{ fee: 500 }, { fee: 900 }]));
    const r = await save(envelope([{ fee: 700 }]));
    expect(r.plans).toMatchObject({ updated: 2 });
    const plans = await db.subscriptionPlan.findMany({
      where: { authorId: creatorId },
      select: { name: true, fee: true, archivedAt: true },
      orderBy: { id: 'asc' }
    });
    expect({ ...plans[0], fee: toAmount(plans[0].fee) }).toMatchObject({
      fee: 700,
      archivedAt: null
    });
    expect(plans[1].archivedAt).not.toBeNull();
  });
});

describe('savePlans: 画像', () => {
  it('画像が 1 枚でも駄目なら 400 で何も書かない（path が分かる）', async () => {
    await mapCreator();
    const e = envelope([{ image: await png(10) }, { image: 'これは画像ではない' }]);
    const err = await save(e).catch((x: unknown) => x);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
    expect((err as HttpError).message).toContain('plans[1].image');
    expect(await rows()).toEqual([]);
    expect(await plansOf()).toEqual([]);
  });

  it('結んだ行にだけバナーを書き、行にハッシュを残す。同じ画像なら書き直さない', async () => {
    await mapCreator();
    const e = envelope([{ image: await png(10) }]);
    expect((await save(e)).banners).toEqual({ written: 1, failed: 0 });
    const [plan] = await plansOf();
    expect(plan.bannerPath).toMatch(/^subscription-plans\/\d+\/banner-/);
    expect(fs.existsSync(path.join(dataDir, plan.bannerPath as string))).toBe(true);
    expect((await rows())[0].bannerSourceHash).toMatch(/^[0-9a-f]{64}$/);

    // 人が付け替えたバナーを、同じ画像の再投函で上書きしない
    await db.subscriptionPlan.update({ where: { id: plan.id }, data: { bannerPath: 'human.png' } });
    expect((await save(e)).banners).toEqual({ written: 0, failed: 0 });
    expect((await plansOf())[0].bannerPath).toBe('human.png');
  });

  it('画像が変われば書き直し、古いバナーは掃除する', async () => {
    await mapCreator();
    await save(envelope([{ image: await png(10) }]));
    const first = (await plansOf())[0].bannerPath as string;
    expect((await save(envelope([{ image: await png(200) }]))).banners.written).toBe(1);
    const second = (await plansOf())[0].bannerPath as string;
    expect(second).not.toBe(first);
    expect(fs.existsSync(path.join(dataDir, first))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, second))).toBe(true);
  });

  it('画像の無いプランが届いても既存のバナーは消さない', async () => {
    await mapCreator();
    await save(envelope([{ image: await png(10) }]));
    const before = (await plansOf())[0].bannerPath;
    await save(envelope([{}]));
    expect((await plansOf())[0].bannerPath).toBe(before);
  });

  it('対応が無い間の画像は捨て、結ばれた次の投函で付く', async () => {
    const e = envelope([{ image: await png(10) }]);
    expect((await save(e)).banners).toEqual({ written: 0, failed: 0 });
    expect((await rows())[0].bannerSourceHash).toBeNull();
    await mapCreator();
    expect((await save(e)).banners.written).toBe(1);
  });

  it('バナーを写せなくても投函は成功し、ハッシュは更新しない（次回やり直す）', async () => {
    const e = envelope([{ image: await png(10) }]);
    await save(e);
    // 受け皿の実体を消してから結ぶ（結んだ時点の写しが失敗する）
    const stored = (await rows())[0].imagePath as string;
    fs.rmSync(path.join(dataDir, stored));
    await mapCreator();
    const r = await save(envelope([{}]));
    expect(r.banners).toEqual({ written: 0, failed: 1 });
    expect(r.unchanged).toBe(1);
    expect((await rows())[0].bannerSourceHash).toBeNull();
    // 同じ画像の再投函で実体が戻り、次回の写しが通る
    expect((await save(e)).banners.written).toBe(1);
  });

  it('対応が無くても画像は受け皿に残り、バナーは書かない', async () => {
    const r = await save(envelope([{ image: await png(10) }]));
    expect(r.banners).toEqual({ written: 0, failed: 0 });
    const row = (await rows())[0];
    expect(row.imagePath).toMatch(/^\.inbox\/plans\/[0-9a-f]{32}\/[0-9a-f]{16}-[0-9a-f]{12}\.png$/);
    expect(row.imageHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.bannerSourceHash).toBeNull();
    expect(fs.existsSync(path.join(dataDir, row.imagePath as string))).toBe(true);
  });

  it('画像を省いた再投函で前の画像を残す', async () => {
    await save(envelope([{ image: await png(10) }]));
    const before = (await rows())[0];
    await save(envelope([{}]));
    const after = (await rows())[0];
    expect(after.imagePath).toBe(before.imagePath);
    expect(after.imageHash).toBe(before.imageHash);
    expect(fs.existsSync(path.join(dataDir, before.imagePath as string))).toBe(true);
  });

  it('画像が変われば列を更新し、同じプランの古いファイルを消す。unchanged の数は変えない', async () => {
    await save(envelope([{ image: await png(10) }, { image: await png(50) }]));
    const [a1, b1] = await rows();
    const r = await save(envelope([{ image: await png(200) }, { image: await png(50) }]));
    expect(r).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
    const [a2, b2] = await rows();
    expect(a2.imagePath).not.toBe(a1.imagePath);
    expect(fs.existsSync(path.join(dataDir, a1.imagePath as string))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, a2.imagePath as string))).toBe(true);
    // 画像が同じ別プランには触れない
    expect(b2.imagePath).toBe(b1.imagePath);
    expect(fs.existsSync(path.join(dataDir, b1.imagePath as string))).toBe(true);
  });

  it('受け皿の画像が先にあり、あとで結ばれた行は次の投函で写る', async () => {
    await save(envelope([{ image: await png(10) }]));
    await mapCreator();
    expect((await save(envelope([{}]))).banners.written).toBe(1);
  });

  it('400 の投函は受け皿のファイルも行も残さない', async () => {
    const e = envelope([{ image: await png(10) }, { image: 'これは画像ではない' }]);
    // 他のテストが dataDir を共有するので、空のディレクトリで確かめる
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'save-plans-400-'));
    await save(e, fresh).catch(() => undefined);
    expect(await rows()).toEqual([]);
    expect(fs.existsSync(path.join(fresh, '.inbox'))).toBe(false);
    fs.rmSync(fresh, { recursive: true, force: true });
  });

  it('書く直前にプランが消えていたら握りつぶす（P2025）', async () => {
    const row = await db.collectedPlan.create({
      data: {
        platformId,
        creatorExternalId: 'c1',
        creatorName: 'n',
        planExternalId: 'x',
        name: 'x',
        fee: 1,
        currency: 'JPY',
        position: 0,
        lastSeenAt: new Date()
      }
    });
    const bytes = Buffer.from(await png(10), 'base64');
    const r = await writePlanBanners(db, dataDir, [
      { rowId: row.id, planId: 987654, bannerSourceHash: null, bytes, sha256: 'a'.repeat(64) }
    ]);
    expect(r).toEqual({ written: 0, failed: 0 });
    expect(fs.existsSync(path.join(dataDir, 'subscription-plans', '987654'))).toBe(false);
  });
});
