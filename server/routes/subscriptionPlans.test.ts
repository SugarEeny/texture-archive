// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createSubscriptionPlansRouter } from './subscriptionPlans';
import { errorHandler } from '../middleware/errorHandler';

// subscriptionContract / subscriptionPlan を丸ごと `deleteMany` するため専用 numbered DB を使う
// （共有 test.db だと、他ファイルが作った契約・プランを並列で消してしまい散発的に落ちる）
const testDbPath = path.resolve(__dirname, '../../prisma/test75.db');
const db = createDb(`file:${testDbPath}`);

// バナーの保存先。このファイルではバナーを扱わないが、ルータの引数として要る
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-subscription-plans-'));
afterAll(async () => {
  await fs.promises.rm(dataDir, { recursive: true, force: true });
});

const app = express();
app.use(express.json());
app.use('/api', createSubscriptionPlansRouter(db, dataDir));
// 本番と同じ整形を通す（無いと HttpError の extra が JSON で返らず HTML になる）
app.use(errorHandler);

const TEST_CREATOR_NAMES = ['クリエイターA', 'クリエイターB', '作者Z'];
const TEST_CONTENT_PREFIX = '__subplan_content__';
const TEST_PLATFORM_PREFIX = '__subplan_platform__';

let defaultCreatorId: number;

// ContentSubscription.planId は plan を Restrict で掴むため、plan を消す前に
// content（Cascade で contentSubscription も一緒に消える）→ platform の順で片付ける
async function cleanupContentFixtures() {
  await db.content.deleteMany({ where: { title: { startsWith: TEST_CONTENT_PREFIX } } });
  await db.platform.deleteMany({ where: { name: { startsWith: TEST_PLATFORM_PREFIX } } });
}

async function ensureContentType(id: string) {
  return db.contentType.upsert({
    where: { id },
    update: {},
    create: { id, name: `${TEST_CONTENT_PREFIX}${id}` }
  });
}

async function createPlatform(name: string) {
  return db.platform.create({
    data: { name: `${TEST_PLATFORM_PREFIX}${name}`, type: 'subscription' }
  });
}

/** プランに紐づく作品（+ContentSubscription）を1件作る。platformId は null も許容する */
async function createSubscribedContent(opts: {
  planId: number;
  platformId: number | null;
  authorId: number;
  title: string;
  deletedAt?: Date;
  parentContentId?: number;
}) {
  const ctype = await ensureContentType(`${TEST_CONTENT_PREFIX}ctype`);
  const content = await db.content.create({
    data: {
      title: `${TEST_CONTENT_PREFIX}${opts.title}`,
      contentTypeId: ctype.id,
      platformId: opts.platformId,
      deletedAt: opts.deletedAt,
      parentContentId: opts.parentContentId
    }
  });
  await db.contentSubscription.create({
    data: { contentId: content.id, authorId: opts.authorId, planId: opts.planId }
  });
  return content;
}

beforeEach(async () => {
  // 契約はプランを FK で掴む（onDelete: Restrict）。先に消さないと plan の deleteMany が落ちる
  await cleanupContentFixtures();
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany({ where: { name: { in: [...TEST_CREATOR_NAMES, '__default__'] } } });
  const creator = await db.creator.create({ data: { name: '__default__' } });
  defaultCreatorId = creator.id;
});

afterEach(async () => {
  await cleanupContentFixtures();
  await db.subscriptionContract.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany({ where: { name: { in: [...TEST_CREATOR_NAMES, '__default__'] } } });
});

describe('GET /api/subscription-plans', () => {
  it('プランが0件のとき空配列を返す', async () => {
    const res = await request(app).get('/api/subscription-plans');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('作成済みプランを tier 昇順で返す', async () => {
    await db.subscriptionPlan.createMany({
      data: [
        { name: 'プレミアム', tier: 1, authorId: defaultCreatorId },
        { name: 'スタンダード', tier: 2, authorId: defaultCreatorId }
      ]
    });
    const res = await request(app).get('/api/subscription-plans');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].name).toBe('プレミアム');
    expect(res.body[1].name).toBe('スタンダード');
  });

  it('各アイテムに usageCount フィールドが含まれる', async () => {
    await db.subscriptionPlan.create({
      data: { name: 'テスト', tier: 1, authorId: defaultCreatorId }
    });
    const res = await request(app).get('/api/subscription-plans');
    expect(res.status).toBe(200);
    expect(typeof res.body[0].usageCount).toBe('number');
  });
});

describe('GET /api/subscription-plans の platformIds', () => {
  it('複数の作品・複数プラットフォームを使う場合、重複なく昇順で載る', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プランA', tier: 1, authorId: defaultCreatorId }
    });
    const platformB = await createPlatform('B');
    const platformA = await createPlatform('A');
    await createSubscribedContent({
      planId: plan.id,
      platformId: platformB.id,
      authorId: defaultCreatorId,
      title: 'c1'
    });
    // 同じプラットフォームを複数作品で使っても platformIds は重複させない
    await createSubscribedContent({
      planId: plan.id,
      platformId: platformB.id,
      authorId: defaultCreatorId,
      title: 'c2'
    });
    await createSubscribedContent({
      planId: plan.id,
      platformId: platformA.id,
      authorId: defaultCreatorId,
      title: 'c3'
    });

    const res = await request(app).get('/api/subscription-plans');
    const item = res.body.find((p: { id: number }) => p.id === plan.id);
    expect(item.platformIds).toEqual([platformA.id, platformB.id].sort((a, b) => a - b));
  });

  it('platform が null の作品は除く', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プランnull', tier: 1, authorId: defaultCreatorId }
    });
    await createSubscribedContent({
      planId: plan.id,
      platformId: null,
      authorId: defaultCreatorId,
      title: 'no_platform'
    });

    const res = await request(app).get('/api/subscription-plans');
    const item = res.body.find((p: { id: number }) => p.id === plan.id);
    expect(item.platformIds).toEqual([]);
  });

  it('作品の無いプランは platformIds: [] になる', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プラン未使用', tier: 1, authorId: defaultCreatorId }
    });
    const res = await request(app).get('/api/subscription-plans');
    const item = res.body.find((p: { id: number }) => p.id === plan.id);
    expect(item.platformIds).toEqual([]);
  });

  it('?authorId= で絞った呼び出しにも platformIds が付く', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プランフィルタ', tier: 1, authorId: defaultCreatorId }
    });
    const platform = await createPlatform('filter');
    await createSubscribedContent({
      planId: plan.id,
      platformId: platform.id,
      authorId: defaultCreatorId,
      title: 'filter_content'
    });

    const res = await request(app).get(`/api/subscription-plans?authorId=${defaultCreatorId}`);
    const item = res.body.find((p: { id: number }) => p.id === plan.id);
    expect(item.platformIds).toEqual([platform.id]);
  });

  it('usageCount と同じ母集団（ゴミ箱の作品・バリアント子も含む）から platformIds を集計する', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プラン母集団', tier: 1, authorId: defaultCreatorId }
    });
    const normalPlatform = await createPlatform('normal');
    const trashedPlatform = await createPlatform('trashed');
    const variantPlatform = await createPlatform('variant');
    const normal = await createSubscribedContent({
      planId: plan.id,
      platformId: normalPlatform.id,
      authorId: defaultCreatorId,
      title: 'normal'
    });
    await createSubscribedContent({
      planId: plan.id,
      platformId: trashedPlatform.id,
      authorId: defaultCreatorId,
      title: 'trashed',
      deletedAt: new Date()
    });
    await createSubscribedContent({
      planId: plan.id,
      platformId: variantPlatform.id,
      authorId: defaultCreatorId,
      title: 'variant',
      parentContentId: normal.id
    });

    const res = await request(app).get('/api/subscription-plans');
    const item = res.body.find((p: { id: number }) => p.id === plan.id);
    expect(item.usageCount).toBe(3);
    expect(item.platformIds).toEqual(
      [normalPlatform.id, trashedPlatform.id, variantPlatform.id].sort((a, b) => a - b)
    );
  });
});

describe('GET /api/subscription-plans (authorName フィルター)', () => {
  it('authorName に一致するクリエイターのプランを返す', async () => {
    const creatorA = await db.creator.create({ data: { name: 'クリエイターA' } });
    const creatorB = await db.creator.create({ data: { name: 'クリエイターB' } });
    await db.subscriptionPlan.createMany({
      data: [
        { name: 'A専用プラン', tier: 1, authorId: creatorA.id },
        { name: '他者プラン', tier: 1, authorId: creatorB.id }
      ]
    });
    const res = await request(app).get(
      `/api/subscription-plans?authorName=${encodeURIComponent('クリエイターA')}`
    );
    expect(res.status).toBe(200);
    const names = res.body.map((p: { name: string }) => p.name);
    expect(names).toContain('A専用プラン');
    expect(names).not.toContain('他者プラン');
  });

  it('authorName に一致するクリエイターがいない場合は全プランを返す', async () => {
    await db.subscriptionPlan.createMany({
      data: [
        { name: 'プランA', tier: 1, authorId: defaultCreatorId },
        { name: 'プランB', tier: 2, authorId: defaultCreatorId }
      ]
    });
    const res = await request(app).get('/api/subscription-plans?authorName=存在しない作者');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});

describe('GET /api/subscription-plans (authorId フィルター)', () => {
  it('authorId に一致するクリエイターのプランだけを返す', async () => {
    const creatorA = await db.creator.create({ data: { name: 'クリエイターA' } });
    const creatorB = await db.creator.create({ data: { name: 'クリエイターB' } });
    await db.subscriptionPlan.createMany({
      data: [
        { name: 'A専用プラン', tier: 1, authorId: creatorA.id },
        { name: '他者プラン', tier: 1, authorId: creatorB.id }
      ]
    });
    const res = await request(app).get(`/api/subscription-plans?authorId=${creatorA.id}`);
    expect(res.status).toBe(200);
    const names = res.body.map((p: { name: string }) => p.name);
    expect(names).toEqual(['A専用プラン']);
  });

  // authorName では引き当てられない実データのケース（Creator は [name, distinguishingText] で一意）。
  // これが id 絞り込みを足した動機そのもの
  it('同名の別クリエイターがいても authorId で指定した方のプランだけを返す', async () => {
    const dupe1 = await db.creator.create({
      data: { name: 'クリエイターA', distinguishingText: '別人1' }
    });
    const dupe2 = await db.creator.create({
      data: { name: 'クリエイターA', distinguishingText: '別人2' }
    });
    await db.subscriptionPlan.createMany({
      data: [
        { name: '別人1のプラン', tier: 1, authorId: dupe1.id },
        { name: '別人2のプラン', tier: 2, authorId: dupe2.id }
      ]
    });
    const res = await request(app).get(`/api/subscription-plans?authorId=${dupe2.id}`);
    expect(res.status).toBe(200);
    const names = res.body.map((p: { name: string }) => p.name);
    expect(names).toEqual(['別人2のプラン']);
  });

  it('authorId と authorName の両方が指定されたら authorId を優先する', async () => {
    const creatorA = await db.creator.create({ data: { name: 'クリエイターA' } });
    const creatorB = await db.creator.create({ data: { name: 'クリエイターB' } });
    await db.subscriptionPlan.createMany({
      data: [
        { name: 'A専用プラン', tier: 1, authorId: creatorA.id },
        { name: 'B専用プラン', tier: 2, authorId: creatorB.id }
      ]
    });
    const res = await request(app).get(
      `/api/subscription-plans?authorId=${creatorA.id}&authorName=${encodeURIComponent('クリエイターB')}`
    );
    expect(res.status).toBe(200);
    const names = res.body.map((p: { name: string }) => p.name);
    expect(names).toEqual(['A専用プラン']);
  });

  it('authorId が数値として読めないとき 400 を返す', async () => {
    const res = await request(app).get('/api/subscription-plans?authorId=abc');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/subscription-plans (archivedAt / includeArchived)', () => {
  it('デフォルトでは archivedAt が設定されたプランは返却されない', async () => {
    await db.subscriptionPlan.createMany({
      data: [
        { name: '現行プラン', tier: 1, authorId: defaultCreatorId, archivedAt: null },
        {
          name: '旧プラン',
          tier: 2,
          authorId: defaultCreatorId,
          archivedAt: new Date('2024-01-01')
        }
      ]
    });
    const res = await request(app).get('/api/subscription-plans');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe('現行プラン');
  });

  it('includeArchived=true のとき廃止済みプランも返す', async () => {
    await db.subscriptionPlan.createMany({
      data: [
        { name: '現行プラン', tier: 1, authorId: defaultCreatorId },
        {
          name: '旧プラン',
          tier: 2,
          authorId: defaultCreatorId,
          archivedAt: new Date('2024-01-01')
        }
      ]
    });
    const res = await request(app).get('/api/subscription-plans?includeArchived=true');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});

describe('PATCH /api/subscription-plans/:id/archive', () => {
  it('archivedAt が null のとき archivedAt がセットされる（廃止）', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'テストプラン', tier: 1, authorId: defaultCreatorId }
    });
    const res = await request(app).patch(`/api/subscription-plans/${plan.id}/archive`);
    expect(res.status).toBe(200);
    const updated = await db.subscriptionPlan.findUnique({ where: { id: plan.id } });
    expect(updated?.archivedAt).not.toBeNull();
  });

  it('archivedAt が設定されているとき null になる（復活）', async () => {
    const plan = await db.subscriptionPlan.create({
      data: {
        name: '廃止済みプラン',
        tier: 1,
        authorId: defaultCreatorId,
        archivedAt: new Date('2024-01-01')
      }
    });
    const res = await request(app).patch(`/api/subscription-plans/${plan.id}/archive`);
    expect(res.status).toBe(200);
    const updated = await db.subscriptionPlan.findUnique({ where: { id: plan.id } });
    expect(updated?.archivedAt).toBeNull();
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).patch('/api/subscription-plans/99999/archive');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/subscription-plans', () => {
  it('name と tier と authorId でプランを作成できる', async () => {
    const res = await request(app)
      .post('/api/subscription-plans')
      .send({ name: 'スタンダード', tier: 1, authorId: defaultCreatorId });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('スタンダード');
    expect(res.body.tier).toBe(1);
    expect(res.body.authorId).toBe(defaultCreatorId);
  });

  it('authorName が一致するクリエイターがいれば authorId を保存する', async () => {
    const creator = await db.creator.create({ data: { name: '作者Z' } });
    const res = await request(app)
      .post('/api/subscription-plans')
      .send({ name: 'Zプラン', tier: 1, authorName: '作者Z' });
    expect(res.status).toBe(201);
    expect(res.body.authorId).toBe(creator.id);
  });

  it('同一作者・同名で2回 POST しても行が増えず、同じ id を返す（冪等）', async () => {
    const first = await request(app)
      .post('/api/subscription-plans')
      .send({ name: '重複プラン', tier: 1, authorId: defaultCreatorId });
    const second = await request(app)
      .post('/api/subscription-plans')
      .send({ name: '重複プラン', tier: 2, authorId: defaultCreatorId });

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    // 既存を返すので tier は最初のまま（後から来た値で上書きしない）
    expect(second.body.tier).toBe(1);
    const count = await db.subscriptionPlan.count({
      where: { authorId: defaultCreatorId, name: '重複プラン' }
    });
    expect(count).toBe(1);
  });

  it('大文字だけ違う名前は別プランとして作られる（SQLite の UNIQUE は大小を区別する）', async () => {
    const upper = await request(app)
      .post('/api/subscription-plans')
      .send({ name: 'PREMIUM', tier: 1, authorId: defaultCreatorId });
    const lower = await request(app)
      .post('/api/subscription-plans')
      .send({ name: 'premium', tier: 1, authorId: defaultCreatorId });

    expect(upper.status).toBe(201);
    expect(lower.status).toBe(201);
    expect(lower.body.id).not.toBe(upper.body.id);
  });

  it('NFD で送っても NFC で保存し、NFC 済みの同名プランへ寄せる', async () => {
    const nfc = 'ガチャ';
    const nfd = nfc.normalize('NFD');
    // 前提: この2つは別の文字列（同じなら以降のアサーションが無意味になる）
    expect(nfd).not.toBe(nfc);

    const created = await request(app)
      .post('/api/subscription-plans')
      .send({ name: nfc, tier: 1, authorId: defaultCreatorId });
    const again = await request(app)
      .post('/api/subscription-plans')
      .send({ name: nfd, tier: 1, authorId: defaultCreatorId });

    expect(again.status).toBe(200);
    expect(again.body.id).toBe(created.body.id);
    const stored = await db.subscriptionPlan.findUnique({ where: { id: created.body.id } });
    expect(stored?.name).toBe(nfc);
  });

  it('作者が違えば同名プランを作れる', async () => {
    const other = await db.creator.create({ data: { name: 'クリエイターB' } });
    const a = await request(app)
      .post('/api/subscription-plans')
      .send({ name: '共通名', tier: 1, authorId: defaultCreatorId });
    const b = await request(app)
      .post('/api/subscription-plans')
      .send({ name: '共通名', tier: 1, authorId: other.id });

    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.body.id).not.toBe(a.body.id);
  });

  it('name が未指定のとき 400 を返す', async () => {
    const res = await request(app)
      .post('/api/subscription-plans')
      .send({ tier: 1, authorId: defaultCreatorId });
    expect(res.status).toBe(400);
  });

  it('tier が未指定のとき 400 を返す', async () => {
    const res = await request(app)
      .post('/api/subscription-plans')
      .send({ name: 'スタンダード', authorId: defaultCreatorId });
    expect(res.status).toBe(400);
  });

  it('authorId も authorName も未指定のとき 400 を返す', async () => {
    const res = await request(app)
      .post('/api/subscription-plans')
      .send({ name: 'スタンダード', tier: 1 });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/subscription-plans/:id', () => {
  it('name を更新できる', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: '旧名', tier: 1, authorId: defaultCreatorId }
    });
    const res = await request(app)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ name: '新名', authorId: defaultCreatorId });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('新名');
  });

  it('tier を更新できる', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プラン', tier: 1, authorId: defaultCreatorId }
    });
    const res = await request(app)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ tier: 2, authorId: defaultCreatorId });
    expect(res.status).toBe(200);
    expect(res.body.tier).toBe(2);
  });

  it('authorId を更新できる', async () => {
    const creatorA = await db.creator.create({ data: { name: 'クリエイターA' } });
    const creatorB = await db.creator.create({ data: { name: 'クリエイターB' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: 'プラン', tier: 1, authorId: creatorA.id }
    });
    const res = await request(app)
      .put(`/api/subscription-plans/${plan.id}`)
      .send({ authorId: creatorB.id });
    expect(res.status).toBe(200);
    expect(res.body.authorId).toBe(creatorB.id);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/subscription-plans/99999')
      .send({ name: 'x', authorId: defaultCreatorId });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/subscription-plans/:id', () => {
  it('使用件数 0 のプランを削除できる', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: 'del', tier: 1, authorId: defaultCreatorId }
    });
    const res = await request(app).delete(`/api/subscription-plans/${plan.id}`);
    expect(res.status).toBe(200);
    const found = await db.subscriptionPlan.findUnique({ where: { id: plan.id } });
    expect(found).toBeNull();
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/subscription-plans/99999');
    expect(res.status).toBe(404);
  });

  // 契約も FK（onDelete: Restrict）で掴んでいる。件数を見ずに delete まで進むと
  // P2003 の一般メッセージになり「作品を外したのに消せない」で詰まる
  it('契約が紐づくプランは 409 で契約件数を返す', async () => {
    const plan = await db.subscriptionPlan.create({
      data: { name: '契約あり', tier: 1, authorId: defaultCreatorId }
    });
    await db.subscriptionContract.create({
      data: { planId: plan.id, amount: 980, cycle: 'monthly', startedAt: new Date('2026-01-01') }
    });
    const res = await request(app).delete(`/api/subscription-plans/${plan.id}`);
    expect(res.status).toBe(409);
    expect(res.body.contractCount).toBe(1);
    expect(res.body.error).toContain('契約');
    const found = await db.subscriptionPlan.findUnique({ where: { id: plan.id } });
    expect(found).not.toBeNull();
  });
});

describe('プランの説明文（description）', () => {
  const create = (body: Record<string, unknown> = {}) =>
    request(app)
      .post('/api/subscription-plans')
      .send({ name: '説明つき', tier: 1, authorId: defaultCreatorId, ...body });

  it('POST で保存され、応答と GET に載る', async () => {
    const res = await create({ description: '特典の説明' });
    expect(res.status).toBe(201);
    expect(res.body.description).toBe('特典の説明');
    const list = await request(app).get('/api/subscription-plans');
    expect(list.body.find((p: { id: number }) => p.id === res.body.id).description).toBe(
      '特典の説明'
    );
  });

  it('省略した POST は null', async () => {
    expect((await create()).body.description).toBeNull();
  });

  it('PUT で変更でき、null で消え、省略では変わらない', async () => {
    const id = (await create({ description: '旧' })).body.id;
    const put = (body: Record<string, unknown>) =>
      request(app).put(`/api/subscription-plans/${id}`).send(body);
    expect((await put({ description: '新' })).body.description).toBe('新');
    expect((await put({ tier: 3 })).body.description).toBe('新');
    expect((await put({ description: null })).body.description).toBeNull();
  });

  it('trim + NFC し、空白だけは null', async () => {
    const nfd = '  か\u3099  ';
    expect((await create({ description: nfd })).body.description).toBe('\u304C');
    const id = (await create({ name: '空', description: '   ' })).body.id;
    const row = await db.subscriptionPlan.findUniqueOrThrow({ where: { id } });
    expect(row.description).toBeNull();
  });

  it('2000 字は通り、2001 字・数値・真偽値は 400（PUT も）', async () => {
    expect((await create({ name: 'ok', description: 'あ'.repeat(2000) })).status).toBe(201);
    expect((await create({ name: 'ng1', description: 'あ'.repeat(2001) })).status).toBe(400);
    expect((await create({ name: 'ng2', description: 5 })).status).toBe(400);
    const id = (await create({ name: 'p' })).body.id;
    for (const description of ['あ'.repeat(2001), 5, true]) {
      const res = await request(app).put(`/api/subscription-plans/${id}`).send({ description });
      expect(res.status).toBe(400);
    }
  });
});
