// @vitest-environment node
/**
 * 不変条件: content_purchases の全行で「サークルか作者のどちらか片方だけ」が入っている
 * （publisher_id IS NULL と author_id IS NULL が必ず食い違う）。
 *
 * DB に CHECK を置かず、アプリ側の書き手（purchaseOwner.ts）で守っている規則なので、
 * 書き込み経路を一巡した後に全行で確かめる。経路を足したらここへ足すこと:
 *   作成 → 側の切り替え（両方向）→ クリエイター統合 → 出版社統合 → 本体の入れ替え → 作品の種類の付け替え。
 * 専用 numbered DB（test253）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import { createTestDb } from './createTestApp';
import { ensureTestUser, stubAuth } from './stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createContentsRouter } from '../routes/contents';
import { applyMerge } from '../helpers/entityMerge/applyMerge';
import { applyPromote } from '../helpers/contents/promote/applyPromote';
import { applyKindChange } from '../helpers/contents/kindChange/applyKindChange';

const db = createTestDb('test253.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-purchase-owner-'));

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, dataDir));
app.use(errorHandler);

beforeEach(async () => {
  await ensureTestUser(db);
  await db.contentPurchase.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
});

afterAll(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

/** XOR を破っている行（両方 null / 両方入り）の content_id。空であるべき */
async function violations(): Promise<number[]> {
  const rows = await db.$queryRaw<{ content_id: number }[]>`
    SELECT content_id FROM content_purchases WHERE (publisher_id IS NULL) = (author_id IS NULL)`;
  return rows.map((r) => r.content_id);
}

async function expectInvariant(stage: string, minRows: number): Promise<void> {
  expect(await violations(), `${stage}: XOR を破る行`).toEqual([]);
  expect(await db.contentPurchase.count(), `${stage}: 行数`).toBeGreaterThanOrEqual(minRows);
}

async function createPurchase(title: string, purchase: object): Promise<number> {
  const res = await request(app)
    .post('/api/contents')
    .send({ title, contentTypeId: 'manga', purchase });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function switchOwner(id: number, purchase: object): Promise<void> {
  const res = await request(app).put(`/api/contents/${id}`).send({ purchase });
  expect(res.status).toBe(200);
}

describe('購入の持ち主の排他（書き込み経路を一巡）', () => {
  it('作成 → 切り替え → クリエイター統合 → 出版社統合 → 本体の入れ替えのあとも全行が XOR', async () => {
    // 作成: サークル 2 件 / 作者 2 件
    const a = await createPurchase('A', { publisher: { name: 'サークル1' } });
    const b = await createPurchase('B', { publisher: { name: 'サークル2' } });
    const c = await createPurchase('C', { author: { name: '作者1' } });
    const d = await createPurchase('D', { author: { name: '作者2' } });
    await expectInvariant('作成', 4);

    // 両方 / どちらも無し は作れず、行も増えない
    const bad = await request(app)
      .post('/api/contents')
      .send({
        title: 'X',
        contentTypeId: 'manga',
        purchase: { publisher: { name: 'p' }, author: { name: 'a' } }
      });
    expect(bad.status).toBe(400);
    await expectInvariant('不正な作成', 4);

    // 側の切り替え（両方向）
    await switchOwner(a, { author: { name: '作者3' } });
    await switchOwner(c, { publisher: { name: 'サークル3' } });
    await expectInvariant('切り替え', 4);
    const switched = await db.contentPurchase.findUniqueOrThrow({ where: { contentId: a } });
    expect(switched.publisherId).toBeNull();

    // クリエイター統合: 作者を持つ行の authorId が to へ移っても片方 null のまま
    const [from, to] = await Promise.all([
      db.creator.findFirstOrThrow({ where: { name: '作者2' } }),
      db.creator.findFirstOrThrow({ where: { name: '作者3' } })
    ]);
    await applyMerge(db, 'creator', { fromId: from.id, toId: to.id, keepName: 'to' });
    await expectInvariant('クリエイター統合', 4);
    expect((await db.contentPurchase.findUniqueOrThrow({ where: { contentId: d } })).authorId).toBe(
      to.id
    );

    // 出版社統合
    const [pFrom, pTo] = await Promise.all([
      db.publisher.findFirstOrThrow({ where: { name: 'サークル2' } }),
      db.publisher.findFirstOrThrow({ where: { name: 'サークル3' } })
    ]);
    await applyMerge(db, 'publisher', { fromId: pFrom.id, toId: pTo.id, keepName: 'to' });
    await expectInvariant('出版社統合', 4);
    expect(
      (await db.contentPurchase.findUniqueOrThrow({ where: { contentId: b } })).publisherId
    ).toBe(pTo.id);

    // 本体の入れ替え: 本体（サークル）と差分（作者）の持ち主が交換される
    const variant = await db.content.create({
      data: { title: 'V', contentTypeId: 'manga', parentContentId: b }
    });
    await db.contentPurchase.create({
      data: { contentId: variant.id, authorId: to.id }
    });
    await expectInvariant('差分の追加', 5);
    await applyPromote(db, dataDir, variant.id);
    await expectInvariant('本体の入れ替え', 5);
    const newMain = await db.contentPurchase.findUniqueOrThrow({
      where: { contentId: variant.id }
    });
    expect(newMain.publisherId).toBe(pTo.id);
    expect(newMain.authorId).toBeNull();
  });

  it('種類の付け替え（サブスク → 購入(作者) / 購入(サークル) → SNS → 購入(サークル)）のあとも全行が XOR', async () => {
    const author = await db.creator.create({ data: { name: '作者' } });
    const plat = await db.platform.create({ data: { name: 'p-kind', type: 'purchase' } });
    const sub = await db.content.create({ data: { title: 'S', contentTypeId: 'manga' } });
    await db.contentSubscription.create({ data: { contentId: sub.id, authorId: author.id } });
    await applyKindChange(db, dataDir, sub.id, {
      to: 'purchase',
      owner: { author: { id: author.id } }
    });
    await expectInvariant('サブスク → 購入(作者)', 1);

    const id = await createPurchase('K', { publisher: { name: 'サークルK' } });
    await applyKindChange(db, dataDir, id, {
      to: 'social_media',
      platformId: null,
      author: { name: '作者K' }
    });
    await expectInvariant('購入 → SNS', 1);
    await applyKindChange(db, dataDir, id, {
      to: 'purchase',
      platformId: plat.id,
      owner: { publisher: { name: 'サークルK' } }
    });
    await expectInvariant('SNS → 購入(サークル)', 2);

    // 持ち主を渡さない付け替えは拒まれ、行も増減しない
    await expect(
      applyKindChange(db, dataDir, sub.id, { to: 'social_media', author: {} })
    ).rejects.toMatchObject({ status: 400 });
    await expectInvariant('不正な付け替え', 2);
  });
});
