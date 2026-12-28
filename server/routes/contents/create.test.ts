// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import { createContentsRouter } from '../contents';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';

// content 系を無条件 deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test91.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));
// HttpError を { error: メッセージ } の JSON に変換する（本番の server/index.ts と同じ）
app.use(errorHandler);

let platformA = 0;
let platformB = 0;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  // Content.seriesId は SetNull なので、Content より後に消さないと参照が残る
  await db.series.deleteMany();
  await db.subscriptionPlan.deleteMany();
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
  // 作品IDの重複テスト用。マスタなので contentType と同じく upsert して消さない
  // （Content から Restrict で参照されるため、消す順序を気にしたくない）
  platformA = (
    await db.platform.upsert({
      where: { name: 'テスト販売所A' },
      create: { name: 'テスト販売所A', type: 'purchase' },
      update: {}
    })
  ).id;
  platformB = (
    await db.platform.upsert({
      where: { name: 'テスト販売所B' },
      create: { name: 'テスト販売所B', type: 'purchase' },
      update: {}
    })
  ).id;
});

afterEach(async () => {
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  // Content.seriesId は SetNull なので、Content より後に消さないと参照が残る
  await db.series.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
});

describe('POST /api/contents - タイトルの NFC 正規化', () => {
  it('NFD（結合文字の濁点）のタイトルは NFC に正規化して保存される', async () => {
    const nfcTitle = 'バラードの夜'.normalize('NFC');
    const nfdTitle = nfcTitle.normalize('NFD');
    expect(nfdTitle).not.toBe(nfcTitle); // 前提: 入力が本当に NFD であること

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: nfdTitle,
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'テスト社' } }
      });

    expect(res.status).toBe(201);
    const saved = await db.content.findUnique({ where: { id: res.body.id } });
    expect(saved?.title).toBe(nfcTitle);
  });
});

describe('POST /api/contents - サブタイプ必須バリデーション', () => {
  it('purchase/subscription/socialMedia のいずれも未指定 → 400', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: 'サブタイプなし', contentTypeId: 'manga' });

    expect(res.status).toBe(400);
  });

  it('purchase を指定するが publisher が未指定 → 400', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: 'パブリッシャーなし', contentTypeId: 'manga', purchase: {} });

    expect(res.status).toBe(400);
  });

  it('purchase.publisher を指定すると contentPurchase が作成される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'パーチェステスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'テストパブリッシャー' } }
      });

    expect(res.status).toBe(201);
    const purchase = await db.contentPurchase.findUnique({ where: { contentId: res.body.id } });
    expect(purchase).not.toBeNull();
    const publisher = await db.publisher.findUnique({ where: { id: purchase!.publisherId! } });
    expect(publisher!.name).toBe('テストパブリッシャー');
  });

  it('subscription 指定時に contentPurchase が作成されない', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'サブスク・購入なし',
        contentTypeId: 'manga',
        subscription: { authorName: '作者テスト' }
      });

    expect(res.status).toBe(201);
    const purchase = await db.contentPurchase.findUnique({ where: { contentId: res.body.id } });
    expect(purchase).toBeNull();
  });
});

describe('POST /api/contents - label', () => {
  it('label を渡すと DB に保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'ラベルテスト',
        contentTypeId: 'manga',
        label: 'ep1',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.label).toBe('ep1');
  });

  it('label を渡さない場合、DB に null が保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'ラベルなし',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.label).toBeNull();
  });
});

describe('POST /api/contents - description', () => {
  const base = {
    title: '紹介文テスト',
    contentTypeId: 'manga',
    purchase: { publisher: { id: null, name: 'PUB' } }
  };

  it('description を渡すと Content.description に保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ ...base, description: '紹介文です' });
    expect(res.status).toBe(201);
    const content = await db.content.findUnique({
      where: { id: res.body.id },
      omit: { description: false }
    });
    expect(content!.description).toBe('紹介文です');
  });

  it('空文字や未指定は null になる', async () => {
    const empty = await request(app)
      .post('/api/contents')
      .send({ ...base, description: '' });
    const none = await request(app).post('/api/contents').send(base);
    for (const r of [empty, none]) {
      expect(r.status).toBe(201);
      const c = await db.content.findUnique({
        where: { id: r.body.id },
        omit: { description: false }
      });
      expect(c!.description).toBeNull();
    }
  });

  it('文字列でなければ 400', async () => {
    const bad = await request(app)
      .post('/api/contents')
      .send({ ...base, description: 123 });
    expect(bad.status).toBe(400);
  });
});

describe('POST /api/contents - externalId / url', () => {
  it('externalId と url を渡すと DB に保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '外部IDテスト',
        contentTypeId: 'manga',
        externalId: 'AB123456',
        url: 'https://example.com/work/AB123456',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.externalId).toBe('AB123456');
    expect(content!.url).toBe('https://example.com/work/AB123456');
  });

  it('前後の空白は除去して保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '外部ID空白あり',
        contentTypeId: 'manga',
        externalId: '  RJ999  ',
        url: '  https://example.com/  ',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.externalId).toBe('RJ999');
    expect(content!.url).toBe('https://example.com/');
  });

  it('未指定・空文字はいずれも null が保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '外部IDなし',
        contentTypeId: 'manga',
        url: '',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.externalId).toBeNull();
    expect(content!.url).toBeNull();
  });
});

describe('POST /api/contents - score', () => {
  it('score を渡さない場合、DB に null が保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'スコアなし',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.score).toBeNull();
  });

  it('score=0 を渡すと DB に 0 が保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'スコア0',
        contentTypeId: 'manga',
        score: 0,
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.score).toBe(0);
  });

  it('score=3 を渡すと DB に 3 が保存される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'スコア3',
        contentTypeId: 'manga',
        score: 3,
        purchase: { publisher: { id: null, name: 'PUB' } }
      });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.score).toBe(3);
  });
});

describe('POST /api/contents - subscription', () => {
  it('subscription.authorName を渡すと ContentSubscription が planId=null で作成される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'サブスクテスト',
        contentTypeId: 'manga',
        subscription: { authorName: '作者A' }
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);

    const sub = await db.contentSubscription.findUnique({ where: { contentId: res.body.id } });
    expect(sub).not.toBeNull();
    expect(sub!.planId).toBeNull();

    const creator = await db.creator.findFirst({ where: { name: '作者A' } });
    expect(creator).not.toBeNull();
  });

  it('subscription.authorName + planId を渡すと ContentSubscription が planId あり で作成される', async () => {
    const author = await db.creator.create({ data: { name: 'プランオーナー' } });
    const plan = await db.subscriptionPlan.create({
      data: { name: 'スタンダード', tier: 1, authorId: author.id }
    });

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'サブスクテスト2',
        contentTypeId: 'manga',
        subscription: { authorName: '作者B', planId: plan.id }
      });

    expect(res.status).toBe(201);

    const sub = await db.contentSubscription.findUnique({ where: { contentId: res.body.id } });
    expect(sub).not.toBeNull();
    expect(sub!.planId).toBe(plan.id);
  });

  it('authorName が既存クリエイターと一致する場合、新規作成せず既存を使用する', async () => {
    const existingCreator = await db.creator.create({ data: { name: '既存作者' } });

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        subscription: { authorName: '既存作者' }
      });

    expect(res.status).toBe(201);

    const sub = await db.contentSubscription.findUnique({ where: { contentId: res.body.id } });
    expect(sub!.authorId).toBe(existingCreator.id);

    const allCreators = await db.creator.findMany({ where: { name: '既存作者' } });
    expect(allCreators).toHaveLength(1);
  });

  it('subscription なしで ContentSubscription が作成されない', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'テストのみ',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'テストPUB' } }
      });

    expect(res.status).toBe(201);

    const sub = await db.contentSubscription.findUnique({ where: { contentId: res.body.id } });
    expect(sub).toBeNull();
  });
});

describe('POST /api/contents - socialMedia', () => {
  beforeEach(async () => {
    await db.contentSocialMedia.deleteMany();
    await db.series.deleteMany();
  });
  afterEach(async () => {
    await db.contentSocialMedia.deleteMany();
    await db.series.deleteMany();
  });

  it('web.authorName を渡すと ContentWeb が authorId あり で作成される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'WEBテスト',
        contentTypeId: 'manga',
        socialMedia: { authorName: 'WEB作者A' }
      });

    expect(res.status).toBe(201);

    const webRow = await db.contentSocialMedia.findUnique({ where: { contentId: res.body.id } });
    expect(webRow).not.toBeNull();
    expect(webRow!.authorId).not.toBeNull();

    const creator = await db.creator.findFirst({ where: { name: 'WEB作者A' } });
    expect(creator).not.toBeNull();
    expect(webRow!.authorId).toBe(creator!.id);
  });

  it('seriesId を渡すと Content に seriesId が設定される', async () => {
    const series = await db.series.create({ data: { title: 'WEBシリーズX' } });

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'WEBシリーズテスト',
        contentTypeId: 'manga',
        seriesId: series.id,
        socialMedia: { authorName: 'WEB作者X' }
      });

    expect(res.status).toBe(201);

    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.seriesId).toBe(series.id);
  });

  it('web.authorName が既存クリエイターと一致する場合、既存を使用する', async () => {
    const existing = await db.creator.create({ data: { name: '既存WEB作者' } });

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'WEB既存作者テスト',
        contentTypeId: 'manga',
        socialMedia: { authorName: '既存WEB作者' }
      });

    expect(res.status).toBe(201);

    const webRow = await db.contentSocialMedia.findUnique({ where: { contentId: res.body.id } });
    expect(webRow!.authorId).toBe(existing.id);

    const allCreators = await db.creator.findMany({ where: { name: '既存WEB作者' } });
    expect(allCreators).toHaveLength(1);
  });

  it('seriesName を渡すと Series が解決されて Content.seriesId に設定される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'WEBシリーズ名テスト',
        contentTypeId: 'manga',
        seriesName: '新シリーズ',
        socialMedia: { authorName: 'WEB作者B' }
      });

    expect(res.status).toBe(201);

    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.seriesId).not.toBeNull();

    const series = await db.series.findUnique({ where: { id: content!.seriesId! } });
    expect(series!.title).toBe('新シリーズ');
  });

  it('web なしで ContentWeb が作成されない', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: 'WEBなし', contentTypeId: 'manga', subscription: { authorName: '作者X' } });

    expect(res.status).toBe(201);

    const webRow = await db.contentSocialMedia.findUnique({ where: { contentId: res.body.id } });
    expect(webRow).toBeNull();
  });
});

describe('POST /api/contents - タグの別名解決', () => {
  // 専用 DB だが、タグは他 describe が消さないため作った分を明示的に片付ける
  const cleanupTags = async () => {
    await db.tagAlias.deleteMany();
    await db.tag.deleteMany();
  };
  beforeEach(cleanupTags);
  afterEach(cleanupTags);

  it('分割された別名（1 つの表記 → 複数タグ）を渡すと両方のタグが付く', async () => {
    const taro = await db.tag.create({ data: { title: '佐藤太郎' } });
    const uniform = await db.tag.create({ data: { title: '制服' } });
    await db.tagAlias.createMany({
      data: [
        { name: '佐藤太郎(制服)', tagId: taro.id },
        { name: '佐藤太郎(制服)', tagId: uniform.id }
      ]
    });

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '別名分割テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } },
        tags: [{ name: '佐藤太郎(制服)' }]
      });

    expect(res.status).toBe(201);
    const assigned = await db.contentTagAssignment.findMany({ where: { contentId: res.body.id } });
    expect(assigned.map((a) => a.tagId).sort()).toEqual([taro.id, uniform.id].sort());
    // 別名は新規タグとして復活しない
    expect(await db.tag.findFirst({ where: { title: '佐藤太郎(制服)' } })).toBeNull();
  });

  it('別名と参照先タグを同時に渡しても重複行を作らない', async () => {
    const taro = await db.tag.create({ data: { title: '佐藤太郎' } });
    await db.tagAlias.create({ data: { name: 'たろう', tagId: taro.id } });

    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '別名重複テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } },
        tags: [{ name: 'たろう' }, { id: taro.id }]
      });

    expect(res.status).toBe(201);
    const assigned = await db.contentTagAssignment.findMany({ where: { contentId: res.body.id } });
    expect(assigned).toHaveLength(1);
    expect(assigned[0].tagId).toBe(taro.id);
  });

  it('別名が無い name は従来どおりタグ本体 → 新規作成で解決する', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '新規タグテスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } },
        tags: [{ name: '新規タグ' }]
      });

    expect(res.status).toBe(201);
    const created = await db.tag.findFirst({ where: { title: '新規タグ' } });
    expect(created).not.toBeNull();
    const assigned = await db.contentTagAssignment.findMany({ where: { contentId: res.body.id } });
    expect(assigned.map((a) => a.tagId)).toEqual([created!.id]);
  });
});

describe('POST /api/contents - 著者の ContentCreatorAssignment 自動追加', () => {
  it('subscription.authorName → ContentCreatorAssignment に author ロールで自動追加される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'サブスク自動追加テスト',
        contentTypeId: 'manga',
        subscription: { authorName: '自動追加作者' }
      });

    expect(res.status).toBe(201);

    const creator = await db.creator.findFirst({ where: { name: '自動追加作者' } });
    const assignment = await db.contentCreatorAssignment.findFirst({
      where: { contentId: res.body.id, creatorId: creator!.id, creatorTypeId: 'author' }
    });
    expect(assignment).not.toBeNull();
  });

  it('web.authorName → ContentCreatorAssignment に author ロールで自動追加される', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: 'WEB自動追加テスト',
        contentTypeId: 'manga',
        socialMedia: { authorName: 'WEB自動追加作者' }
      });

    expect(res.status).toBe(201);

    const creator = await db.creator.findFirst({ where: { name: 'WEB自動追加作者' } });
    const assignment = await db.contentCreatorAssignment.findFirst({
      where: { contentId: res.body.id, creatorId: creator!.id, creatorTypeId: 'author' }
    });
    expect(assignment).not.toBeNull();
  });

  it('creators に同クリエイター × author ロールを手動追加しても重複しない', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '重複防止テスト',
        contentTypeId: 'manga',
        subscription: { authorName: '重複テスト作者' },
        creators: [{ name: '重複テスト作者', roleId: 'author' }]
      });

    expect(res.status).toBe(201);

    const creator = await db.creator.findFirst({ where: { name: '重複テスト作者' } });
    const assignments = await db.contentCreatorAssignment.findMany({
      where: { contentId: res.body.id, creatorId: creator!.id, creatorTypeId: 'author' }
    });
    expect(assignments).toHaveLength(1);
  });
});

describe('POST /api/contents - 同じプラットフォームの同じ作品ID', () => {
  const post = (body: Record<string, unknown>) =>
    request(app)
      .post('/api/contents')
      .send({
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'テスト社' } },
        ...body
      });

  it('同じプラットフォームに同じ作品IDを 2 件登録すると 409', async () => {
    const first = await post({ title: '1件目', platformId: platformA, externalId: 'X-100' });
    expect(first.status).toBe(201);

    const second = await post({ title: '2件目', platformId: platformA, externalId: 'X-100' });
    expect(second.status).toBe(409);
    // 500 に化けていないこと（mapPrismaError を通っている証明）
    expect(second.body.error).toContain('作品ID');

    expect(await db.content.count()).toBe(1);
  });

  it('プラットフォームが違えば同じ作品IDでも登録できる', async () => {
    expect((await post({ title: 'A', platformId: platformA, externalId: 'X-200' })).status).toBe(
      201
    );
    expect((await post({ title: 'B', platformId: platformB, externalId: 'X-200' })).status).toBe(
      201
    );
    expect(await db.content.count()).toBe(2);
  });

  // SQLite の UNIQUE は NULL を互いに別物として扱う。この 2 件は「制約がそもそも
  // 発火しない」ことの確認で、手入力の作品やバリアントが弾かれないための担保
  it('作品IDが未設定なら同じプラットフォームに何件でも登録できる', async () => {
    expect((await post({ title: 'A', platformId: platformA })).status).toBe(201);
    expect((await post({ title: 'B', platformId: platformA })).status).toBe(201);
    expect(await db.content.count()).toBe(2);
  });

  it('プラットフォームが未設定なら同じ作品IDでも何件でも登録できる', async () => {
    expect((await post({ title: 'A', externalId: 'X-300' })).status).toBe(201);
    expect((await post({ title: 'B', externalId: 'X-300' })).status).toBe(201);
    expect(await db.content.count()).toBe(2);
  });

  it('空文字の作品IDは null として扱われ、重複しない', async () => {
    expect((await post({ title: 'A', platformId: platformA, externalId: '  ' })).status).toBe(201);
    expect((await post({ title: 'B', platformId: platformA, externalId: '' })).status).toBe(201);
    const rows = await db.content.findMany({ select: { externalId: true } });
    expect(rows.every((r) => r.externalId === null)).toBe(true);
  });

  // 重複を先読みで弾く目的は「マスタを作る前に落ちること」。resolveSeries は
  // find-or-create なので、409 になってもシリーズだけが残ってゴミが増えていた
  it('重複で 409 になったときはシリーズマスタを作らない', async () => {
    expect(
      (await post({ title: '1件目', platformId: platformA, externalId: 'X-400' })).status
    ).toBe(201);
    const before = await db.series.count();

    const res = await post({
      title: '2件目',
      platformId: platformA,
      externalId: 'X-400',
      seriesName: '未登録のシリーズ'
    });

    expect(res.status).toBe(409);
    expect(await db.series.count()).toBe(before);
    expect(await db.series.findUnique({ where: { title: '未登録のシリーズ' } })).toBeNull();
  });

  it('重複しなければ従来どおりシリーズマスタが作られる', async () => {
    const res = await post({
      title: 'A',
      platformId: platformA,
      externalId: 'X-410',
      seriesName: '新しいシリーズ'
    });

    expect(res.status).toBe(201);
    const series = await db.series.findUnique({ where: { title: '新しいシリーズ' } });
    expect(series).not.toBeNull();
    const saved = await db.content.findUnique({ where: { id: res.body.id } });
    expect(saved?.seriesId).toBe(series!.id);
  });

  // 先読みで弾いても、競合ですり抜けて P2002 で弾かれても、呼び出し側から見た応答は
  // 同じでなければならない（create.ts はメッセージを 1 つの定数で共有している）
  it('先読みで弾いた 409 のメッセージは P2002 経由と同じ', async () => {
    expect((await post({ title: 'A', platformId: platformA, externalId: 'X-420' })).status).toBe(
      201
    );

    const res = await post({ title: 'B', platformId: platformA, externalId: 'X-420' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('同じプラットフォームに同じ作品IDの作品が既にあります');
  });

  // 複合 unique は deletedAt を見ないので、ゴミ箱の作品とも衝突する。
  // 先読みが deletedAt を除外すると、ここが 409 のまま素通りして P2002 に落ちる
  // （＝マスタが作られてしまう）ので、シリーズが増えないことまで確かめる
  it('論理削除済みの作品と同じ作品IDでも 409 になり、シリーズマスタも作らない', async () => {
    const first = await post({ title: '削除済み', platformId: platformA, externalId: 'X-430' });
    expect(first.status).toBe(201);
    await db.content.update({ where: { id: first.body.id }, data: { deletedAt: new Date() } });

    const res = await post({
      title: '同じ作品ID',
      platformId: platformA,
      externalId: 'X-430',
      seriesName: 'ゴミ箱と衝突したシリーズ'
    });

    expect(res.status).toBe(409);
    expect(await db.series.count()).toBe(0);
  });
});

describe('POST /api/contents - 世に出た日付と日時', () => {
  const base = {
    title: '日時テスト',
    contentTypeId: 'manga',
    purchase: { publisher: { id: null, name: 'PUB' } }
  };

  it('日付は暦の日付（UTC 0 時）、日時は UTC の瞬間で保存する', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ ...base, releaseDate: '2023-10-17', releasedAt: '2023-10-17T23:52:41+09:00' });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.releaseDate!.toISOString()).toBe('2023-10-17T00:00:00.000Z');
    expect(content!.releasedAt!.toISOString()).toBe('2023-10-17T14:52:41.000Z');
  });

  // 旧フォームは「YYYY-MM-DD HH:mm」を送り、サーバのプロセス TZ で解釈されて日付がずれていた
  it('日付に時刻が付いていても日付の部分だけを暦の日付として読む', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ ...base, releaseDate: '2024-12-01 00:00' });

    expect(res.status).toBe(201);
    const content = await db.content.findUnique({ where: { id: res.body.id } });
    expect(content!.releaseDate!.toISOString()).toBe('2024-12-01T00:00:00.000Z');
    expect(content!.releasedAt).toBeNull();
  });

  it('オフセットの無い日時は 400（推定で時刻を作らない）', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ ...base, releaseDate: '2023-10-17', releasedAt: '2023-10-17T23:52:41' });
    expect(res.status).toBe(400);
    expect(await db.content.count()).toBe(0);
  });

  it('日付の無い日時は 400', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ ...base, releasedAt: '2023-10-17T23:52:41+09:00' });
    expect(res.status).toBe(400);
  });

  it('日付の形が違えば 400', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({ ...base, releaseDate: '2023/10/17' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/contents - purchase のサークル / 作者（排他）', () => {
  it('purchase.author だけ指定すると authorId で作成され publisherId は null、作者クレジットも入る', async () => {
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '作者から購入',
        contentTypeId: 'manga',
        purchase: { author: { id: null, name: '個人作者' } }
      });

    expect(res.status).toBe(201);
    const purchase = await db.contentPurchase.findUniqueOrThrow({
      where: { contentId: res.body.id }
    });
    expect(purchase.publisherId).toBeNull();
    const assignments = await db.contentCreatorAssignment.findMany({
      where: { contentId: res.body.id }
    });
    expect(assignments).toHaveLength(1);
    expect(assignments[0].creatorId).toBe(purchase.authorId);
    expect(assignments[0].creatorTypeId).toBe('author');
  });

  it('publisher と author の両方を指定すると 400 で作品もマスタも作らない', async () => {
    // publisher は beforeEach で消されないので、過去の実行の残りが数に混ざらないようにする
    await db.publisher.deleteMany({ where: { name: 'P両方' } });
    const res = await request(app)
      .post('/api/contents')
      .send({
        title: '両方',
        contentTypeId: 'manga',
        purchase: { publisher: { name: 'P両方' }, author: { name: 'A両方' } }
      });

    expect(res.status).toBe(400);
    expect(await db.content.count({ where: { title: '両方' } })).toBe(0);
    expect(await db.publisher.count({ where: { name: 'P両方' } })).toBe(0);
    expect(await db.creator.count({ where: { name: 'A両方' } })).toBe(0);
  });
});

describe('POST /api/contents - relations', () => {
  const body = (over: Record<string, unknown> = {}) => ({
    title: '関連つき',
    contentTypeId: 'manga',
    purchase: { publisher: { id: null, name: '関連テスト出版' } },
    ...over
  });
  const other = async (data: Record<string, unknown> = {}) =>
    (await db.content.create({ data: { title: '相手', contentTypeId: 'manga', ...data } })).id;

  it('所持と未所持の関連を作品と一緒に作る', async () => {
    const partner = await other();
    const res = await request(app)
      .post('/api/contents')
      .send(
        body({
          relations: [
            { partnerContentId: partner, role: 'prequel' },
            { externalTitle: '続き', externalUrl: 'example.com/next', role: 'sequel' }
          ]
        })
      );
    expect(res.status).toBe(201);
    const rows = await db.contentRelation.findMany({ orderBy: { id: 'asc' } });
    expect(rows).toMatchObject([
      { contentId: partner, partnerContentId: res.body.id, role: 'sequel' },
      { contentId: res.body.id, partnerContentId: null, externalUrl: 'https://example.com/next' }
    ]);
  });

  it('relations を送らなければ関連は作らない', async () => {
    const res = await request(app).post('/api/contents').send(body());
    expect(res.status).toBe(201);
    expect(await db.contentRelation.count()).toBe(0);
  });

  it.each([
    ['形の不備', () => [{ role: 'related' }]],
    ['相手が存在しない', () => [{ partnerContentId: 999999, role: 'related' }]],
    [
      '同じ相手が 2 回（本体とバリアント）',
      (main: number, variant: number) => [
        { partnerContentId: main, role: 'related' },
        { partnerContentId: variant, role: 'sequel' }
      ]
    ],
    [
      '同じ URL が 2 回',
      () => [
        { externalTitle: 'a', externalUrl: 'https://example.com/a', role: 'related' },
        { externalTitle: 'b', externalUrl: 'http://www.example.com/a/', role: 'sequel' }
      ]
    ]
  ])('%s は 400 で、作品もマスタも残らない', async (_name, relations) => {
    const main = await other();
    const variant = await other({ parentContentId: main });
    const before = await db.content.count();
    const res = await request(app)
      .post('/api/contents')
      .send(
        body({
          seriesName: '残ってはいけない',
          purchase: { publisher: { id: null, name: '残ってはいけない出版' } },
          relations: relations(main, variant)
        })
      );
    expect(res.status).toBe(400);
    expect(await db.content.count()).toBe(before);
    expect(await db.series.count()).toBe(0);
    expect(await db.publisher.count({ where: { name: '残ってはいけない出版' } })).toBe(0);
  });
});
