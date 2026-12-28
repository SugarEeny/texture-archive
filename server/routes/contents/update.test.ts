// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { createContentsRouter } from '../contents';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';

const testDbPath = path.resolve(__dirname, '../../../prisma/test31.db');
const db = createDb(`file:${testDbPath}`);

let platformId = 0;

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));
// HttpError を { error: メッセージ } の JSON に変換する（本番の server/index.ts と同じ）
app.use(errorHandler);

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  // プランは creator を Restrict で参照するので、creator より先に消す
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG集'],
    ['image', '画像'],
    ['voice', '音声作品'],
    ['audio', 'オーディオ'],
    ['files', 'その他ファイル']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  // 作品IDの重複テスト用。マスタなので contentType と同じく upsert して消さない
  platformId = (
    await db.platform.upsert({
      where: { name: 'テスト販売所' },
      create: { name: 'テスト販売所', type: 'purchase' },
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
  // プランは creator を Restrict で参照するので、creator より先に消す
  await db.subscriptionPlan.deleteMany();
  await db.creator.deleteMany();
});

describe('PUT /api/contents/:id - タイトルの NFC 正規化', () => {
  it('NFD（結合文字の濁点）のタイトルは NFC に正規化して保存される', async () => {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: '元タイトル',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.id;

    const nfcTitle = 'バラードの夜'.normalize('NFC');
    const nfdTitle = nfcTitle.normalize('NFD');
    expect(nfdTitle).not.toBe(nfcTitle);

    const res = await request(app).put(`/api/contents/${id}`).send({ title: nfdTitle });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.title).toBe(nfcTitle);
  });
});

describe('PUT /api/contents/:id - label', () => {
  it('label を渡すと Content.label が更新される', async () => {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.id;

    const res = await request(app).put(`/api/contents/${id}`).send({ label: 'ep1' });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.label).toBe('ep1');
  });

  it('label: null を渡すと Content.label が null になる', async () => {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    const id = createRes.body.id;
    await db.content.update({ where: { id }, data: { label: 'before' } });

    const res = await request(app).put(`/api/contents/${id}`).send({ label: null });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.label).toBeNull();
  });

  it('label を省略しても PUT は成功し既存 label は変わらない', async () => {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    const id = createRes.body.id;
    await db.content.update({ where: { id }, data: { label: 'original' } });

    const res = await request(app).put(`/api/contents/${id}`).send({ title: '新タイトル' });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.label).toBe('original');
  });
});

describe('PUT /api/contents/:id - description', () => {
  async function makeContent(): Promise<number> {
    const r = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    return r.body.id;
  }
  const read = (id: number) =>
    db.content.findUnique({ where: { id }, omit: { description: false } });

  it('description を更新できる', async () => {
    const id = await makeContent();
    const res = await request(app).put(`/api/contents/${id}`).send({ description: '新しい紹介文' });
    expect(res.status).toBe(200);
    expect((await read(id))!.description).toBe('新しい紹介文');
  });

  it('空文字と null は null に畳む', async () => {
    const id = await makeContent();
    await db.content.update({ where: { id }, data: { description: 'before' } });
    await request(app).put(`/api/contents/${id}`).send({ description: '' });
    expect((await read(id))!.description).toBeNull();

    await db.content.update({ where: { id }, data: { description: 'before' } });
    await request(app).put(`/api/contents/${id}`).send({ description: null });
    expect((await read(id))!.description).toBeNull();
  });

  it('省略したら変更しない', async () => {
    const id = await makeContent();
    await db.content.update({ where: { id }, data: { description: 'keep' } });
    const res = await request(app).put(`/api/contents/${id}`).send({ title: '別題' });
    expect(res.status).toBe(200);
    expect((await read(id))!.description).toBe('keep');
  });
});

describe('PUT /api/contents/:id - externalId / url', () => {
  async function createContent() {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(createRes.status).toBe(201);
    return createRes.body.id as number;
  }

  it('externalId と url を渡すと更新される', async () => {
    const id = await createContent();

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ externalId: 'AB123456', url: 'https://example.com/work' });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.externalId).toBe('AB123456');
    expect(content!.url).toBe('https://example.com/work');
  });

  it('空文字を渡すと null になる', async () => {
    const id = await createContent();
    await db.content.update({
      where: { id },
      data: { externalId: 'RJ1', url: 'https://example.com/' }
    });

    const res = await request(app).put(`/api/contents/${id}`).send({ externalId: '', url: '' });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.externalId).toBeNull();
    expect(content!.url).toBeNull();
  });

  it('省略した場合は既存の値が変わらない', async () => {
    const id = await createContent();
    await db.content.update({
      where: { id },
      data: { externalId: 'RJ1', url: 'https://example.com/' }
    });

    const res = await request(app).put(`/api/contents/${id}`).send({ title: '新タイトル' });

    expect(res.status).toBe(200);
    const content = await db.content.findUnique({ where: { id } });
    expect(content!.externalId).toBe('RJ1');
    expect(content!.url).toBe('https://example.com/');
  });
});

describe('PUT /api/contents/:id - variantLabels', () => {
  it('variantLabels を渡すと各バリアントの label が更新される', async () => {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'メイン',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    const mainId = createRes.body.id;

    const variant = await db.content.create({
      data: { title: 'メイン', contentTypeId: 'manga', parentContentId: mainId }
    });

    const res = await request(app)
      .put(`/api/contents/${mainId}`)
      .send({ variantLabels: [{ id: variant.id, label: 'DLC1' }] });

    expect(res.status).toBe(200);
    const updated = await db.content.findUnique({ where: { id: variant.id } });
    expect(updated!.label).toBe('DLC1');
  });
});

describe('PUT /api/contents/:id - contentTypeId グループバリデーション', () => {
  async function createContent(contentTypeId: string) {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: 'テスト', contentTypeId, purchase: { publisher: { id: null, name: 'PUB' } } });
    expect(res.status).toBe(201);
    return res.body.id as number;
  }

  it('同グループ変更 (manga → cg) → 200', async () => {
    const id = await createContent('manga');
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'cg' });
    expect(res.status).toBe(200);
  });

  it('異グループ変更 (manga → voice) → 400', async () => {
    const id = await createContent('manga');
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'voice' });
    expect(res.status).toBe(400);
  });

  it('contentTypeId 省略 → 200（影響なし）', async () => {
    const id = await createContent('manga');
    const res = await request(app).put(`/api/contents/${id}`).send({ title: '新タイトル' });
    expect(res.status).toBe(200);
  });

  it('同じ contentTypeId への更新 (manga → manga) → 200', async () => {
    const id = await createContent('manga');
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'manga' });
    expect(res.status).toBe(200);
  });

  it('同グループ変更 (files → files) → 200', async () => {
    const id = await createContent('files');
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'files' });
    expect(res.status).toBe(200);
  });

  it('異グループ変更 (files → manga) → 400', async () => {
    const id = await createContent('files');
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'manga' });
    expect(res.status).toBe(400);
  });

  it('異グループ変更 (manga → files) → 400', async () => {
    const id = await createContent('manga');
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'files' });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/contents/:id - variantUpdates contentTypeId グループバリデーション', () => {
  async function createContentWithVariant(parentTypeId: string, variantTypeId: string) {
    const parentRes = await request(app)
      .post('/api/contents')
      .send({
        title: '親',
        contentTypeId: parentTypeId,
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(parentRes.status).toBe(201);
    const parentId = parentRes.body.id as number;

    const variant = await db.content.create({
      data: { title: '親', contentTypeId: variantTypeId, parentContentId: parentId }
    });
    return { parentId, variantId: variant.id };
  }

  it('親 manga・バリアント manga → 200（同グループ）', async () => {
    const { parentId, variantId } = await createContentWithVariant('manga', 'manga');
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'manga' }] });
    expect(res.status).toBe(200);
  });

  it('親 manga・バリアント cg → 200（同グループ）', async () => {
    const { parentId, variantId } = await createContentWithVariant('manga', 'manga');
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'cg' }] });
    expect(res.status).toBe(200);
  });

  it('親 manga・バリアント voice → 400（異グループ）', async () => {
    const { parentId, variantId } = await createContentWithVariant('manga', 'manga');
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'voice' }] });
    expect(res.status).toBe(400);
  });

  it('親 files・バリアント files → 200（同グループ）', async () => {
    const { parentId, variantId } = await createContentWithVariant('files', 'files');
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'files' }] });
    expect(res.status).toBe(200);
  });

  it('親 files・バリアント manga → 400（異グループ）', async () => {
    const { parentId, variantId } = await createContentWithVariant('files', 'files');
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'manga' }] });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/contents/:id - アップロード済みの作品形式変更', () => {
  // path が非 null = finalize 済み。保存レイアウト（cbz か個別画像か）が確定しており、
  // manga/cg ↔ image の切り替えはビューアーの解釈が変わって壊れる
  async function createUploadedContent(contentTypeId: string, uploaded: boolean) {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: 'テスト', contentTypeId, purchase: { publisher: { id: null, name: 'PUB' } } });
    expect(res.status).toBe(201);
    const id = res.body.id as number;
    if (uploaded) {
      await db.content.update({ where: { id }, data: { path: `purchase/1/${id}` } });
    }
    return id;
  }

  it.each([
    ['manga', 'image'],
    ['cg', 'image'],
    ['image', 'manga'],
    ['image', 'cg']
  ])('アップロード済みの %s → %s は 400 で拒否する', async (from, to) => {
    const id = await createUploadedContent(from, true);
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: to });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('アップロード済み');
    const after = await db.content.findUnique({ where: { id } });
    expect(after!.contentTypeId).toBe(from);
  });

  it.each([
    ['manga', 'cg'],
    ['cg', 'manga'],
    ['voice', 'audio'],
    ['audio', 'voice']
  ])('アップロード済みでも %s → %s は許可する', async (from, to) => {
    const id = await createUploadedContent(from, true);
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: to });
    expect(res.status).toBe(200);
    const after = await db.content.findUnique({ where: { id } });
    expect(after!.contentTypeId).toBe(to);
  });

  it('アップロード前（path が null）なら manga → image を許可する', async () => {
    const id = await createUploadedContent('manga', false);
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'image' });
    expect(res.status).toBe(200);
    const after = await db.content.findUnique({ where: { id } });
    expect(after!.contentTypeId).toBe('image');
  });

  it('アップロード済みでもグループ跨ぎは従来どおり 400 になる', async () => {
    const id = await createUploadedContent('manga', true);
    const res = await request(app).put(`/api/contents/${id}`).send({ contentTypeId: 'voice' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('互換性のない');
  });
});

describe('PUT /api/contents/:id - アップロード済みバリアントの作品形式変更', () => {
  async function createParentWithVariant(variantTypeId: string, variantUploaded: boolean) {
    const parentRes = await request(app)
      .post('/api/contents')
      .send({
        title: '親',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(parentRes.status).toBe(201);
    const parentId = parentRes.body.id as number;
    const variant = await db.content.create({
      data: {
        title: '親',
        contentTypeId: variantTypeId,
        parentContentId: parentId,
        path: variantUploaded ? `purchase/1/${parentId}/v` : null
      }
    });
    return { parentId, variantId: variant.id };
  }

  it('アップロード済みバリアントの manga → image は 400 で拒否する', async () => {
    const { parentId, variantId } = await createParentWithVariant('manga', true);
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'image' }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('アップロード済み');
    const after = await db.content.findUnique({ where: { id: variantId } });
    expect(after!.contentTypeId).toBe('manga');
  });

  it('アップロード済みバリアントでも manga → cg は許可する', async () => {
    const { parentId, variantId } = await createParentWithVariant('manga', true);
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'cg' }] });
    expect(res.status).toBe(200);
    const after = await db.content.findUnique({ where: { id: variantId } });
    expect(after!.contentTypeId).toBe('cg');
  });

  it('アップロード前のバリアントなら manga → image を許可する', async () => {
    const { parentId, variantId } = await createParentWithVariant('manga', false);
    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({ variantUpdates: [{ id: variantId, contentTypeId: 'image' }] });
    expect(res.status).toBe(200);
    const after = await db.content.findUnique({ where: { id: variantId } });
    expect(after!.contentTypeId).toBe('image');
  });
});

describe('PUT /api/contents/:id - アップロード中ガード', () => {
  let testDataDir: string;
  let guardApp: ReturnType<typeof express>;
  let contentId: number;

  beforeEach(async () => {
    testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-guard-test-'));
    guardApp = express();
    guardApp.use(express.json());
    guardApp.use('/api', createContentsRouter(db, testDataDir));

    const createRes = await request(guardApp)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(createRes.status).toBe(201);
    contentId = createRes.body.id;
  });

  afterEach(() => {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  });

  it('処理中でない場合 → 200', async () => {
    const res = await request(guardApp)
      .put(`/api/contents/${contentId}`)
      .send({ title: '新タイトル' });
    expect(res.status).toBe(200);
  });

  it('.staging/<id>/ にファイルがある場合 → 409', async () => {
    const slotDir = path.join(testDataDir, '.staging', String(contentId), 'slot_0');
    fs.mkdirSync(slotDir, { recursive: true });
    fs.writeFileSync(path.join(slotDir, 'video.mp4'), 'data');

    const res = await request(guardApp)
      .put(`/api/contents/${contentId}`)
      .send({ title: '新タイトル' });
    expect(res.status).toBe(409);
  });

  it('.tusd_uploads に contentId 一致 .info がある場合 → 409', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    fs.writeFileSync(
      path.join(tusDir, 'abc.info'),
      JSON.stringify({ ID: 'abc', MetaData: { contentId: String(contentId) } })
    );

    const res = await request(guardApp)
      .put(`/api/contents/${contentId}`)
      .send({ title: '新タイトル' });
    expect(res.status).toBe(409);
  });
});

describe('PUT /api/contents/:id - バグ修正回帰テスト', () => {
  beforeEach(async () => {
    // CreatorType のシード（syncCreators が必要とする）
    await db.creatorType.upsert({
      where: { id: 'author' },
      create: { id: 'author', name: '著者' },
      update: {}
    });
  });

  async function createParentWithVariant() {
    const parentRes = await request(app)
      .post('/api/contents')
      .send({
        title: '親コンテンツ',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(parentRes.status).toBe(201);
    const parentId = parentRes.body.id as number;
    const variant = await db.content.create({
      data: { title: '親コンテンツ', contentTypeId: 'manga', parentContentId: parentId }
    });
    return { parentId, variantId: variant.id };
  }

  // バグ A: 新規名入力クリエイター (id: null) が 400 にならず保存できる
  it('バリアントに id: null クリエイターを追加 → 200', async () => {
    const { parentId, variantId } = await createParentWithVariant();

    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({
        variantUpdates: [
          {
            id: variantId,
            creators: [{ id: null, name: '新人作家', roleId: 'author' }],
            tags: []
          }
        ]
      });

    expect(res.status).toBe(200);
    const assignments = await db.contentCreatorAssignment.findMany({
      where: { contentId: variantId }
    });
    expect(assignments.length).toBe(1);
  });

  // バグ A: 新規名入力クリエイターをトップレベルコンテンツに追加
  it('トップレベルに id: null クリエイターを追加 → 200', async () => {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(createRes.status).toBe(201);
    const id = createRes.body.id as number;

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({
        creators: [{ id: null, name: '新人作家', roleId: 'author' }],
        creatorMode: 'overwrite'
      });

    expect(res.status).toBe(200);
    const assignments = await db.contentCreatorAssignment.findMany({ where: { contentId: id } });
    expect(assignments.length).toBe(1);
  });

  // バグ B: maturityRatingId が空文字のバリアント更新が 500 にならず 200 で完了
  it('バリアントに maturityRatingId: "" を送っても 200（null に正規化）', async () => {
    const { parentId, variantId } = await createParentWithVariant();

    const res = await request(app)
      .put(`/api/contents/${parentId}`)
      .send({
        variantUpdates: [{ id: variantId, maturityRatingId: '', tags: [], creators: [] }]
      });

    expect(res.status).toBe(200);
    const updated = await db.content.findUnique({ where: { id: variantId } });
    expect(updated!.maturityRatingId).toBeNull();
  });
});

describe('PUT /api/contents/:id - サブスクのプラン付け替え', () => {
  /** 作者1人とプラン2つを持つサブスク作品を作る */
  async function createSubscriptionContent() {
    const author = await db.creator.create({ data: { name: '作者P' } });
    const [planA, planB] = await Promise.all([
      db.subscriptionPlan.create({ data: { name: 'プランA', tier: 1, authorId: author.id } }),
      db.subscriptionPlan.create({ data: { name: 'プランB', tier: 2, authorId: author.id } })
    ]);
    // プラットフォーム種別は Content の列ではなく、どの関連テーブルを持つかで決まる
    const content = await db.content.create({
      data: { title: 'サブスク作品', contentTypeId: 'manga' }
    });
    await db.contentSubscription.create({
      data: { contentId: content.id, authorId: author.id, planId: planA.id }
    });
    return { contentId: content.id, planA, planB };
  }

  it('planId を送るとプランが差し替わる', async () => {
    const { contentId, planB } = await createSubscriptionContent();

    const res = await request(app)
      .put(`/api/contents/${contentId}`)
      .send({ subscription: { planId: planB.id } });

    expect(res.status).toBe(200);
    const sub = await db.contentSubscription.findUnique({ where: { contentId } });
    expect(sub!.planId).toBe(planB.id);
  });

  it('planId: null でプランを外せる', async () => {
    const { contentId } = await createSubscriptionContent();

    await request(app)
      .put(`/api/contents/${contentId}`)
      .send({ subscription: { planId: null } });

    const sub = await db.contentSubscription.findUnique({ where: { contentId } });
    expect(sub!.planId).toBeNull();
  });

  it('planId を省略したときはプランを変更しない（作者だけ直せる）', async () => {
    const { contentId, planA } = await createSubscriptionContent();

    await request(app)
      .put(`/api/contents/${contentId}`)
      .send({ subscription: { authorName: '作者P' } });

    const sub = await db.contentSubscription.findUnique({ where: { contentId } });
    expect(sub!.planId).toBe(planA.id);
  });
});

describe('PUT /api/contents/:id - 同じプラットフォームの同じ作品ID', () => {
  const create = (title: string, over: Record<string, unknown> = {}) =>
    request(app)
      .post('/api/contents')
      .send({
        title,
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } },
        ...over
      });

  it('他の作品と同じ作品IDへ更新しようとすると 409', async () => {
    const a = await create('A', { platformId, externalId: 'Y-100' });
    const b = await create('B', { platformId, externalId: 'Y-200' });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const res = await request(app).put(`/api/contents/${b.body.id}`).send({ externalId: 'Y-100' });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('作品ID');

    // 巻き戻っていること（更新が部分的に通っていない）
    const row = await db.content.findUniqueOrThrow({ where: { id: b.body.id } });
    expect(row.externalId).toBe('Y-200');
  });

  it('自分自身の作品IDを同じ値で書き直しても 200', async () => {
    const a = await create('A', { platformId, externalId: 'Y-300' });
    const res = await request(app).put(`/api/contents/${a.body.id}`).send({ externalId: 'Y-300' });
    expect(res.status).toBe(200);
  });

  it('プラットフォームが違えば同じ作品IDへ更新できる', async () => {
    const other = await db.platform.upsert({
      where: { name: 'テスト販売所2' },
      create: { name: 'テスト販売所2', type: 'purchase' },
      update: {}
    });
    const a = await create('A', { platformId, externalId: 'Y-400' });
    const b = await create('B', { platformId: other.id });
    expect(a.status).toBe(201);

    const res = await request(app).put(`/api/contents/${b.body.id}`).send({ externalId: 'Y-400' });
    expect(res.status).toBe(200);
  });
});

describe('PUT /api/contents/:id - readingDirection（作品の綴じ方向）', () => {
  async function createContent() {
    const createRes = await request(app)
      .post('/api/contents')
      .send({
        title: 'テスト',
        contentTypeId: 'manga',
        purchase: { publisher: { id: null, name: 'PUB' } }
      });
    expect(createRes.status).toBe(201);
    return createRes.body.id as number;
  }

  async function readDirection(id: number) {
    return (await db.content.findUniqueOrThrow({ where: { id } })).readingDirection;
  }

  it('rtl / ltr を保存でき、null で外せる', async () => {
    const id = await createContent();

    let res = await request(app).put(`/api/contents/${id}`).send({ readingDirection: 'rtl' });
    expect(res.status).toBe(200);
    expect(await readDirection(id)).toBe('rtl');

    res = await request(app).put(`/api/contents/${id}`).send({ readingDirection: 'ltr' });
    expect(res.status).toBe(200);
    expect(await readDirection(id)).toBe('ltr');

    res = await request(app).put(`/api/contents/${id}`).send({ readingDirection: null });
    expect(res.status).toBe(200);
    expect(await readDirection(id)).toBeNull();
  });

  it('キーを省略すると変更しない', async () => {
    const id = await createContent();
    await db.content.update({ where: { id }, data: { readingDirection: 'rtl' } });

    const res = await request(app).put(`/api/contents/${id}`).send({ title: '改題' });
    expect(res.status).toBe(200);
    expect(await readDirection(id)).toBe('rtl');
  });

  it('語彙外の値は 400', async () => {
    const id = await createContent();

    const res = await request(app).put(`/api/contents/${id}`).send({ readingDirection: 'ttb' });
    expect(res.status).toBe(400);
    expect(await readDirection(id)).toBeNull();
  });
});

describe('PUT /api/contents/:id - 世に出た日付と日時', () => {
  async function createWith(releaseDate: string | null, releasedAt: string | null) {
    const content = await db.content.create({
      data: {
        title: '日時テスト',
        contentTypeId: 'manga',
        releaseDate: releaseDate ? new Date(releaseDate) : null,
        releasedAt: releasedAt ? new Date(releasedAt) : null
      }
    });
    return content.id;
  }
  async function readRelease(id: number) {
    const c = await db.content.findUnique({
      where: { id },
      select: { releaseDate: true, releasedAt: true }
    });
    return {
      releaseDate: c!.releaseDate?.toISOString() ?? null,
      releasedAt: c!.releasedAt?.toISOString() ?? null
    };
  }

  it('日付と日時を一緒に送ると両方を書く', async () => {
    const id = await createWith(null, null);
    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ releaseDate: '2023-10-17', releasedAt: '2023-10-17T14:52:41Z' });
    expect(res.status).toBe(200);
    expect(await readRelease(id)).toEqual({
      releaseDate: '2023-10-17T00:00:00.000Z',
      releasedAt: '2023-10-17T14:52:41.000Z'
    });
  });

  it('日付だけ送って同じ日なら、時刻を残す', async () => {
    const id = await createWith('2023-10-17', '2023-10-17T14:52:41Z');
    const res = await request(app).put(`/api/contents/${id}`).send({ releaseDate: '2023-10-17' });
    expect(res.status).toBe(200);
    expect((await readRelease(id)).releasedAt).toBe('2023-10-17T14:52:41.000Z');
  });

  it('日付だけ送って日付が変わるなら、時刻を外す（別の日の時刻を残さない）', async () => {
    const id = await createWith('2023-10-17', '2023-10-17T14:52:41Z');
    const res = await request(app).put(`/api/contents/${id}`).send({ releaseDate: '2023-10-20' });
    expect(res.status).toBe(200);
    expect(await readRelease(id)).toEqual({
      releaseDate: '2023-10-20T00:00:00.000Z',
      releasedAt: null
    });
  });

  it('日付を消すと時刻も消える', async () => {
    const id = await createWith('2023-10-17', '2023-10-17T14:52:41Z');
    const res = await request(app).put(`/api/contents/${id}`).send({ releaseDate: null });
    expect(res.status).toBe(200);
    expect(await readRelease(id)).toEqual({ releaseDate: null, releasedAt: null });
  });

  it('日時だけ null にすると時刻だけ消え、日付は残る', async () => {
    const id = await createWith('2023-10-17', '2023-10-17T14:52:41Z');
    const res = await request(app).put(`/api/contents/${id}`).send({ releasedAt: null });
    expect(res.status).toBe(200);
    expect(await readRelease(id)).toEqual({
      releaseDate: '2023-10-17T00:00:00.000Z',
      releasedAt: null
    });
  });

  it('日付を送らずに日時だけ書くのは 400（日付とずれた時刻を作らない）', async () => {
    const id = await createWith('2023-10-17', null);
    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ releasedAt: '2023-10-17T14:52:41Z' });
    expect(res.status).toBe(400);
    expect((await readRelease(id)).releasedAt).toBeNull();
  });

  it('日付を消しながら日時を書くのは 400', async () => {
    const id = await createWith('2023-10-17', null);
    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ releaseDate: null, releasedAt: '2023-10-17T14:52:41Z' });
    expect(res.status).toBe(400);
  });

  it('オフセットの無い日時は 400', async () => {
    const id = await createWith(null, null);
    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ releaseDate: '2023-10-17', releasedAt: '2023-10-17T23:52:41' });
    expect(res.status).toBe(400);
    expect(await readRelease(id)).toEqual({ releaseDate: null, releasedAt: null });
  });

  it('日付に時刻が付いていても日付の部分だけを読む（旧フォームの形）', async () => {
    const id = await createWith(null, null);
    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ releaseDate: '2024-12-01 00:00' });
    expect(res.status).toBe(200);
    expect((await readRelease(id)).releaseDate).toBe('2024-12-01T00:00:00.000Z');
  });
});

describe('PUT /api/contents/:id - purchase のサークル / 作者の切り替え', () => {
  async function createPurchase(purchase: object): Promise<number> {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: '購入', contentTypeId: 'manga', purchase });
    expect(res.status).toBe(201);
    return res.body.id;
  }

  it('サークル → 作者へ切り替えると publisherId が null になる', async () => {
    const id = await createPurchase({ publisher: { id: null, name: 'PUB' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ purchase: { author: { id: null, name: '個人作者' } } });

    expect(res.status).toBe(200);
    const row = await db.contentPurchase.findUniqueOrThrow({ where: { contentId: id } });
    expect(row.publisherId).toBeNull();
    const creator = await db.creator.findUniqueOrThrow({ where: { id: row.authorId! } });
    expect(creator.name).toBe('個人作者');
  });

  it('作者 → サークルへ切り替えると authorId が null になる', async () => {
    const id = await createPurchase({ author: { id: null, name: '個人作者' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ purchase: { publisher: { id: null, name: 'PUB' } } });

    expect(res.status).toBe(200);
    const row = await db.contentPurchase.findUniqueOrThrow({ where: { contentId: id } });
    expect(row.authorId).toBeNull();
    expect(row.publisherId).not.toBeNull();
  });

  it('サークルと作者を同時に送ると 400 で何も変わらない', async () => {
    const id = await createPurchase({ publisher: { id: null, name: 'PUB' } });
    const before = await db.contentPurchase.findUniqueOrThrow({ where: { contentId: id } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ purchase: { publisher: { name: 'PUB2' }, author: { name: 'A' } } });

    expect(res.status).toBe(400);
    const after = await db.contentPurchase.findUniqueOrThrow({ where: { contentId: id } });
    expect(after).toEqual(before);
  });
});

describe('PUT /api/contents/:id - 作品の作者は常に著者クレジットにいる', () => {
  beforeEach(async () => {
    await db.creatorType.upsert({
      where: { id: 'author' },
      create: { id: 'author', name: '著者' },
      update: {}
    });
  });

  async function createPurchase(purchase: object): Promise<number> {
    const res = await request(app)
      .post('/api/contents')
      .send({ title: '購入', contentTypeId: 'manga', purchase });
    expect(res.status).toBe(201);
    return res.body.id;
  }

  async function creditNames(contentId: number): Promise<string[]> {
    const rows = await db.contentCreatorAssignment.findMany({
      where: { contentId, creatorTypeId: 'author' },
      include: { creator: true }
    });
    return rows.map((r) => r.creator.name).sort();
  }

  it('サークル → 作者へ切り替えると、その作者が著者として入る', async () => {
    const id = await createPurchase({ publisher: { id: null, name: 'PUB' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ purchase: { author: { id: null, name: '個人作者' } } });

    expect(res.status).toBe(200);
    expect(await creditNames(id)).toEqual(['個人作者']);
  });

  it('クレジットの上書きと同時に送っても、作者は消されずに入る', async () => {
    const id = await createPurchase({ publisher: { id: null, name: 'PUB' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({
        purchase: { author: { id: null, name: '個人作者' } },
        creators: [{ id: null, name: '別の作家', roleId: 'author' }],
        creatorMode: 'overwrite'
      });

    expect(res.status).toBe(200);
    expect(await creditNames(id)).toEqual(['個人作者', '別の作家']);
  });

  it('作者 A → 作者 B へ替えると B が入る（A は外さない）', async () => {
    const id = await createPurchase({ author: { id: null, name: '作者A' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ purchase: { author: { id: null, name: '作者B' } } });

    expect(res.status).toBe(200);
    expect(await creditNames(id)).toEqual(['作者A', '作者B']);
  });

  it('作者を替えない保存でも、購入の作者の著者クレジットは消えない', async () => {
    // 編集画面はこの行を伏せた一覧（mapCreatorList）を上書きで送ってくるので、消すと戻せない
    const id = await createPurchase({ author: { id: null, name: '個人作者' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({ purchase: { author: { id: null, name: '個人作者' } }, creators: [] });

    expect(res.status).toBe(200);
    expect(await creditNames(id)).toEqual(['個人作者']);
  });

  it('クレジットだけを送った保存でも、サブスクの作者の著者クレジットは消えない', async () => {
    const created = await request(app)
      .post('/api/contents')
      .send({
        title: 'サブスク',
        contentTypeId: 'manga',
        subscription: { authorName: 'サブスク作者' }
      });
    expect(created.status).toBe(201);

    const res = await request(app).put(`/api/contents/${created.body.id}`).send({ creators: [] });

    expect(res.status).toBe(200);
    expect(await creditNames(created.body.id)).toEqual(['サブスク作者']);
  });

  it('クレジットだけを送った保存でも、SNS の作者の著者クレジットは消えない', async () => {
    const created = await request(app)
      .post('/api/contents')
      .send({ title: 'SNS', contentTypeId: 'manga', socialMedia: { authorName: 'SNS作者' } });
    expect(created.status).toBe(201);

    const res = await request(app).put(`/api/contents/${created.body.id}`).send({ creators: [] });

    expect(res.status).toBe(200);
    expect(await creditNames(created.body.id)).toEqual(['SNS作者']);
  });

  it('サークルの作品はクレジットを上書きしても誰も足さない', async () => {
    const id = await createPurchase({ publisher: { id: null, name: 'PUB' } });

    const res = await request(app).put(`/api/contents/${id}`).send({ creators: [] });

    expect(res.status).toBe(200);
    expect(await creditNames(id)).toEqual([]);
  });

  it('既にクレジットにいる作者は二重に入らない', async () => {
    const id = await createPurchase({ publisher: { id: null, name: 'PUB' } });

    const res = await request(app)
      .put(`/api/contents/${id}`)
      .send({
        purchase: { author: { id: null, name: '個人作者' } },
        creators: [{ id: null, name: '個人作者', roleId: 'author' }]
      });

    expect(res.status).toBe(200);
    expect(await creditNames(id)).toEqual(['個人作者']);
  });
});

describe('PUT /api/contents/:id - relationChanges', () => {
  const make = async (title: string) =>
    (await db.content.create({ data: { title, contentTypeId: 'manga' } })).id;
  const put = (id: number, body: object) => request(app).put(`/api/contents/${id}`).send(body);
  const rows = () => db.contentRelation.findMany({ orderBy: { id: 'asc' } });

  it('追加・変更・削除をまとめて適用する（外した相手を同じ保存で付け直せる）', async () => {
    const [a, b, c] = [await make('a'), await make('b'), await make('c')];
    await put(a, {
      relationChanges: {
        add: [
          { partnerContentId: b, role: 'related' },
          { partnerContentId: c, role: 'related' }
        ]
      }
    });
    const [first, second] = await rows();

    const res = await put(a, {
      relationChanges: {
        remove: [first.id],
        update: [{ id: second.id, note: 'memo' }],
        add: [{ partnerContentId: b, role: 'sequel' }]
      }
    });

    expect(res.status).toBe(200);
    expect(await rows()).toMatchObject([
      { partnerContentId: c, note: 'memo' },
      { contentId: a, partnerContentId: b, role: 'sequel' }
    ]);
  });

  it('relationChanges を送らなければ関連は変わらない', async () => {
    const [a, b] = [await make('a'), await make('b')];
    await put(a, { relationChanges: { add: [{ partnerContentId: b, role: 'related' }] } });
    const before = await rows();
    expect((await put(a, { title: 'a2' })).status).toBe(200);
    expect(await rows()).toEqual(before);
  });

  it('形の不備は 400 で、他の項目も保存しない', async () => {
    const a = await make('a');
    const res = await put(a, { title: '変更後', relationChanges: { add: [{ role: 'x' }] } });
    expect(res.status).toBe(400);
    expect((await db.content.findUniqueOrThrow({ where: { id: a } })).title).toBe('a');
  });

  it('関連付けの適用に失敗したら、他の項目も関連も巻き戻す', async () => {
    const [a, b] = [await make('a'), await make('b')];
    const res = await put(a, {
      title: '変更後',
      relationChanges: {
        add: [
          { partnerContentId: b, role: 'related' },
          { partnerContentId: b, role: 'sequel' }
        ]
      }
    });
    expect(res.status).toBe(409);
    expect((await db.content.findUniqueOrThrow({ where: { id: a } })).title).toBe('a');
    expect(await rows()).toEqual([]);
  });
});
