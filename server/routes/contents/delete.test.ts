// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb, type PrismaClient } from '../../helpers/prismaClient';
import path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { createContentsRouter } from '../contents';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';

// content 系を無条件 deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test92.db');
const db = createDb(`file:${testDbPath}`);

const testBaseDir = '/tmp/contentsDelete-test';

let dataDir: string;
let app: express.Application;

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-delete-test-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsRouter(db, dataDir));
  // HttpError の extra（どの作品が参照されているか）を JSON で受け取るために要る。
  // 無いと express の既定ハンドラが HTML を返し、status しか検証できない
  app.use(errorHandler);
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  // fileSourceContentId は onDelete: Restrict なので、借り手が居ると
  // content.deleteMany() が FK 違反で落ちる。先に参照を外す
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.subscriptionPlan.deleteMany();
  for (const [id, name] of [['manga', '漫画']] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  if (fs.existsSync(testBaseDir)) {
    fs.rmSync(testBaseDir, { recursive: true, force: true });
  }
});

afterEach(async () => {
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await db.contentSubscription.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.priceRecord.deleteMany();
  // fileSourceContentId は onDelete: Restrict なので、借り手が居ると
  // content.deleteMany() が FK 違反で落ちる。先に参照を外す
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.subscriptionPlan.deleteMany();
  if (fs.existsSync(testBaseDir)) {
    fs.rmSync(testBaseDir, { recursive: true, force: true });
  }
});

describe('DELETE /api/contents/:id/permanent', () => {
  it('存在しない ID で 404 を返す', async () => {
    const res = await request(app).delete('/api/contents/9999/permanent');
    expect(res.status).toBe(404);
  });

  // サムネイルは作品を作った時点で contents/{id}/.meta へ書かれるが、path は finalize が成功して
  // 初めて入る。finalize の前に失敗した作品を消すと、サムネイルだけのフォルダが残っていた
  it('content.path が null でも既定の置き場 contents/{id} をフォルダごと消して DB レコードを削除する', async () => {
    const main = await db.content.create({
      data: { title: 'メイン', contentTypeId: 'manga' }
    });
    const ownDir = path.join(dataDir, 'contents', String(main.id));
    fs.mkdirSync(path.join(ownDir, '.meta'), { recursive: true });
    fs.writeFileSync(path.join(ownDir, '.meta', 'thumbnail.webp'), Buffer.from('thumb'));

    const res = await request(app).delete(`/api/contents/${main.id}/permanent`);
    expect(res.status).toBe(200);
    expect(fs.existsSync(ownDir)).toBe(false);
    const found = await db.content.findUnique({ where: { id: main.id } });
    expect(found).toBeNull();
  });

  // 移す前に止まったアップロードの置き場。作品が消えると誰も finalize しない
  it('permanent 削除時に受け取り途中の置き場 .staging/{id} も消える', async () => {
    const content = await db.content.create({ data: { title: 'テスト', contentTypeId: 'manga' } });
    const stagingDir = path.join(dataDir, '.staging', String(content.id));
    fs.mkdirSync(path.join(stagingDir, 'slot_0'), { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'slot_0', 'book.cbz'), Buffer.from('cbz'));

    const res = await request(app).delete(`/api/contents/${content.id}/permanent`);
    expect(res.status).toBe(200);
    expect(fs.existsSync(stagingDir)).toBe(false);
  });

  it('バリアント削除でバリアントディレクトリのみ削除され、メインディレクトリは残る', async () => {
    // ディレクトリ構造: testBaseDir/content-dir/main-slot, testBaseDir/content-dir/variant-slot
    const contentDir = path.join(testBaseDir, 'content-dir');
    const mainSlotDir = path.join(contentDir, '1');
    const variantSlotDir = path.join(contentDir, '2');

    fs.mkdirSync(mainSlotDir, { recursive: true });
    fs.mkdirSync(variantSlotDir, { recursive: true });
    fs.writeFileSync(path.join(mainSlotDir, 'main.txt'), 'main content');
    fs.writeFileSync(path.join(variantSlotDir, 'variant.txt'), 'variant content');

    const main = await db.content.create({
      data: { title: 'メイン', contentTypeId: 'manga', path: mainSlotDir }
    });
    const variant = await db.content.create({
      data: {
        title: 'バリアント',
        contentTypeId: 'manga',
        path: variantSlotDir,
        parentContentId: main.id
      }
    });

    const res = await request(app).delete(`/api/contents/${variant.id}/permanent`);
    expect(res.status).toBe(200);

    // バリアントのスロットディレクトリが削除されている
    expect(fs.existsSync(variantSlotDir)).toBe(false);

    // メインのスロットディレクトリとファイルが残っている
    expect(fs.existsSync(mainSlotDir)).toBe(true);
    expect(fs.existsSync(path.join(mainSlotDir, 'main.txt'))).toBe(true);

    // バリアント DB レコードが削除されている
    expect(await db.content.findUnique({ where: { id: variant.id } })).toBeNull();
    // メイン DB レコードが残っている
    expect(await db.content.findUnique({ where: { id: main.id } })).not.toBeNull();
  });

  it('メインコンテンツ削除でコンテンツディレクトリ全体（バリアントスロット含む）が削除される', async () => {
    // ディレクトリ構造: testBaseDir/content-dir/1 (main), testBaseDir/content-dir/2 (variant)
    const contentDir = path.join(testBaseDir, 'content-dir');
    const mainSlotDir = path.join(contentDir, '1');
    const variantSlotDir = path.join(contentDir, '2');

    fs.mkdirSync(mainSlotDir, { recursive: true });
    fs.mkdirSync(variantSlotDir, { recursive: true });
    fs.writeFileSync(path.join(mainSlotDir, 'main.txt'), 'main content');
    fs.writeFileSync(path.join(variantSlotDir, 'variant.txt'), 'variant content');

    const main = await db.content.create({
      data: { title: 'メイン', contentTypeId: 'manga', path: mainSlotDir }
    });
    await db.content.create({
      data: {
        title: 'バリアント',
        contentTypeId: 'manga',
        path: variantSlotDir,
        parentContentId: main.id
      }
    });

    const res = await request(app).delete(`/api/contents/${main.id}/permanent`);
    expect(res.status).toBe(200);

    // メインスロット・バリアントスロット・コンテンツディレクトリがすべて削除されている
    expect(fs.existsSync(mainSlotDir)).toBe(false);
    expect(fs.existsSync(variantSlotDir)).toBe(false);
    expect(fs.existsSync(contentDir)).toBe(false);

    // メイン DB レコードが削除されている（cascade でバリアントも削除される）
    expect(await db.content.findUnique({ where: { id: main.id } })).toBeNull();
  });

  it('permanent 削除時に画質キャッシュディレクトリが消える', async () => {
    const content = await db.content.create({ data: { title: 'テスト', contentTypeId: 'manga' } });
    const cacheDir = path.join(dataDir, '.cache', 'page', String(content.id));
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, '1-low.webp'), Buffer.from('fake'));

    const res = await request(app).delete(`/api/contents/${content.id}/permanent`);
    expect(res.status).toBe(200);
    expect(fs.existsSync(cacheDir)).toBe(false);
  });

  it('ソフト削除（DELETE /contents/:id）ではキャッシュを残す', async () => {
    const content = await db.content.create({ data: { title: 'テスト', contentTypeId: 'manga' } });
    const cacheDir = path.join(dataDir, '.cache', 'page', String(content.id));
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, '1-low.webp'), Buffer.from('keep'));

    const res = await request(app).delete(`/api/contents/${content.id}`);
    expect(res.status).toBe(200);
    expect(fs.existsSync(cacheDir)).toBe(true);
  });
});

describe('POST /api/contents/batch-restore', () => {
  it('選択した複数コンテンツを子バリアントごと復元する', async () => {
    const deletedAt = new Date();
    const a = await db.content.create({
      data: { title: 'A', contentTypeId: 'manga', deletedAt }
    });
    const b = await db.content.create({
      data: { title: 'B', contentTypeId: 'manga', deletedAt }
    });
    const variant = await db.content.create({
      data: { title: 'A-バリアント', contentTypeId: 'manga', deletedAt, parentContentId: a.id }
    });
    const untouched = await db.content.create({
      data: { title: '残す', contentTypeId: 'manga', deletedAt }
    });

    const res = await request(app)
      .post('/api/contents/batch-restore')
      .send({ ids: [a.id, b.id] });
    expect(res.status).toBe(200);

    for (const id of [a.id, b.id, variant.id]) {
      expect((await db.content.findUnique({ where: { id } }))?.deletedAt).toBeNull();
    }
    // 選ばれていないものはゴミ箱に残る
    expect(
      (await db.content.findUnique({ where: { id: untouched.id } }))?.deletedAt
    ).not.toBeNull();
  });

  it('ids が空なら 400 を返す', async () => {
    const res = await request(app).post('/api/contents/batch-restore').send({ ids: [] });
    expect(res.status).toBe(400);
  });

  // 一括系は id をボディで受けるためパスベースのガードをすり抜ける。可視 id への絞り込みが
  // 効かないと、視聴制限ユーザーが見えないはずの作品を復元できてしまう
  it('視聴制限で見えない作品は復元しない', async () => {
    for (const [id, name] of [
      ['all', '全年齢'],
      ['r18', 'R18']
    ] as const) {
      await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
    }
    const deletedAt = new Date();
    const visible = await db.content.create({
      data: { title: '全年齢', contentTypeId: 'manga', maturityRatingId: 'all', deletedAt }
    });
    const hidden = await db.content.create({
      data: { title: 'R18', contentTypeId: 'manga', maturityRatingId: 'r18', deletedAt }
    });

    const restrictedApp = express();
    restrictedApp.use(express.json());
    // admin は isUnrestricted で素通しになるため、制限が効く role='user' で確かめる
    // （writeGuard はこの手組みアプリには挟まっていない＝ガードをすり抜けた想定の多層防御）
    restrictedApp.use(stubAuth({ role: 'user', allowedMaturityIds: ['all'], allowUnrated: false }));
    restrictedApp.use('/api', createContentsRouter(db, dataDir));

    const res = await request(restrictedApp)
      .post('/api/contents/batch-restore')
      .send({ ids: [visible.id, hidden.id] });
    expect(res.status).toBe(200);

    expect((await db.content.findUnique({ where: { id: visible.id } }))?.deletedAt).toBeNull();
    expect((await db.content.findUnique({ where: { id: hidden.id } }))?.deletedAt).not.toBeNull();
  });
});

describe('POST /api/contents/batch-permanent', () => {
  it('選択した複数コンテンツをファイルごと完全削除する', async () => {
    const contentDir = path.join(testBaseDir, 'content-dir');
    const aDir = path.join(contentDir, '1');
    const bDir = path.join(contentDir, '2');
    fs.mkdirSync(aDir, { recursive: true });
    fs.mkdirSync(bDir, { recursive: true });
    fs.writeFileSync(path.join(aDir, 'a.txt'), 'a');
    fs.writeFileSync(path.join(bDir, 'b.txt'), 'b');

    const a = await db.content.create({
      data: { title: 'A', contentTypeId: 'manga', path: aDir, deletedAt: new Date() }
    });
    const b = await db.content.create({
      data: { title: 'B', contentTypeId: 'manga', path: bDir, deletedAt: new Date() }
    });
    const keep = await db.content.create({
      data: { title: '残す', contentTypeId: 'manga', deletedAt: new Date() }
    });

    const res = await request(app)
      .post('/api/contents/batch-permanent')
      .send({ ids: [a.id, b.id] });
    expect(res.status).toBe(200);

    expect(fs.existsSync(aDir)).toBe(false);
    expect(fs.existsSync(bDir)).toBe(false);
    expect(await db.content.findUnique({ where: { id: a.id } })).toBeNull();
    expect(await db.content.findUnique({ where: { id: b.id } })).toBeNull();
    expect(await db.content.findUnique({ where: { id: keep.id } })).not.toBeNull();
  });

  it('子バリアントのファイルとページキャッシュも削除する', async () => {
    const contentDir = path.join(testBaseDir, 'content-dir');
    const mainDir = path.join(contentDir, '1');
    const variantDir = path.join(contentDir, '2');
    fs.mkdirSync(mainDir, { recursive: true });
    fs.mkdirSync(variantDir, { recursive: true });

    const main = await db.content.create({
      data: { title: 'メイン', contentTypeId: 'manga', path: mainDir, deletedAt: new Date() }
    });
    const variant = await db.content.create({
      data: {
        title: 'バリアント',
        contentTypeId: 'manga',
        path: variantDir,
        parentContentId: main.id
      }
    });
    const variantCacheDir = path.join(dataDir, '.cache', 'page', String(variant.id));
    fs.mkdirSync(variantCacheDir, { recursive: true });
    fs.writeFileSync(path.join(variantCacheDir, '1-low.webp'), Buffer.from('fake'));

    const res = await request(app)
      .post('/api/contents/batch-permanent')
      .send({ ids: [main.id] });
    expect(res.status).toBe(200);

    expect(fs.existsSync(variantDir)).toBe(false);
    expect(fs.existsSync(variantCacheDir)).toBe(false);
    expect(await db.content.findUnique({ where: { id: main.id } })).toBeNull();
    expect(await db.content.findUnique({ where: { id: variant.id } })).toBeNull();
  });

  it('ids が空なら 400 を返す', async () => {
    const res = await request(app).post('/api/contents/batch-permanent').send({ ids: [] });
    expect(res.status).toBe(400);
  });
});

describe('ファイル実体を貸している作品の削除', () => {
  const makePair = async (): Promise<{ lender: number; borrower: number }> => {
    const lender = await db.content.create({ data: { title: '貸し元', contentTypeId: 'manga' } });
    const borrower = await db.content.create({
      data: { title: '借り手', contentTypeId: 'manga', fileSourceContentId: lender.id }
    });
    return { lender: lender.id, borrower: borrower.id };
  };

  it('完全削除は 409 で止まり、どの作品に参照されているかを返す', async () => {
    const { lender, borrower } = await makePair();
    const res = await request(app).delete(`/api/contents/${lender}/permanent`);
    expect(res.status).toBe(409);
    expect(res.body.blocked[0].id).toBe(lender);
    expect(res.body.blocked[0].borrowers[0].id).toBe(borrower);
    // 消えていないこと
    expect(await db.content.count({ where: { id: lender } })).toBe(1);
  });

  it('ゴミ箱へ移す操作も 409 で止まる（FK では止まらないため）', async () => {
    const { lender } = await makePair();
    const res = await request(app).delete(`/api/contents/${lender}`);
    expect(res.status).toBe(409);
    const after = await db.content.findUnique({ where: { id: lender } });
    expect(after?.deletedAt).toBeNull();
  });

  it('一括削除は 1 件でも貸し元が混ざれば全体を拒否する', async () => {
    const { lender } = await makePair();
    const plain = await db.content.create({ data: { title: '無関係', contentTypeId: 'manga' } });
    const res = await request(app)
      .post('/api/contents/batch-delete')
      .send({ ids: [plain.id, lender] });
    expect(res.status).toBe(409);
    // 巻き添えで消えていないこと
    const stillThere = await db.content.findUnique({ where: { id: plain.id } });
    expect(stillThere?.deletedAt).toBeNull();
  });

  it('一括完全削除も同様に拒否する', async () => {
    const { lender } = await makePair();
    const res = await request(app)
      .post('/api/contents/batch-permanent')
      .send({ ids: [lender] });
    expect(res.status).toBe(409);
  });

  it('借り手のほうは普通に削除できる', async () => {
    const { borrower } = await makePair();
    expect((await request(app).delete(`/api/contents/${borrower}/permanent`)).status).toBe(200);
  });

  it('参照が外れれば貸し元も削除できる', async () => {
    const { lender, borrower } = await makePair();
    await db.content.update({ where: { id: borrower }, data: { fileSourceContentId: null } });
    expect((await request(app).delete(`/api/contents/${lender}/permanent`)).status).toBe(200);
  });
});

// 削除の 4 経路に同じガードが入っていること（判定の細部は uploadingGuard.test.ts）
describe('アップロードが終わっていない作品の削除', () => {
  async function seedActiveUpload(db: PrismaClient, contentId: number): Promise<void> {
    const userId = await ensureTestUser(db);
    await db.uploadTask.create({
      data: {
        id: `active-${contentId}`,
        userId,
        usernameSnapshot: 'fixture',
        contentId,
        titleSnapshot: 't',
        mode: 'create',
        status: 'uploading',
        fileCount: 1,
        totalBytes: 1n,
        slotsJson: '[]',
        startedAt: new Date(),
        heartbeatAt: new Date()
      }
    });
  }

  beforeEach(async () => {
    await db.uploadTask.deleteMany();
  });

  it('ゴミ箱へ移す操作は 409 で止まり、どの作品かを返す', async () => {
    const c = await db.content.create({ data: { title: '上げ中', contentTypeId: 'manga' } });
    await seedActiveUpload(db, c.id);
    const res = await request(app).delete(`/api/contents/${c.id}`);
    expect(res.status).toBe(409);
    expect(res.body.uploading).toEqual([{ id: c.id, title: '上げ中' }]);
    expect((await db.content.findUnique({ where: { id: c.id } }))?.deletedAt).toBeNull();
  });

  it('完全削除も 409 で止まる', async () => {
    const c = await db.content.create({ data: { title: '上げ中', contentTypeId: 'manga' } });
    await seedActiveUpload(db, c.id);
    const res = await request(app).delete(`/api/contents/${c.id}/permanent`);
    expect(res.status).toBe(409);
    expect(await db.content.count({ where: { id: c.id } })).toBe(1);
  });

  it('一括のゴミ箱移動は 1 件でも混ざれば全体を止める', async () => {
    const busy = await db.content.create({ data: { title: '上げ中', contentTypeId: 'manga' } });
    const plain = await db.content.create({ data: { title: '無関係', contentTypeId: 'manga' } });
    await seedActiveUpload(db, busy.id);
    const res = await request(app)
      .post('/api/contents/batch-delete')
      .send({ ids: [plain.id, busy.id] });
    expect(res.status).toBe(409);
    expect((await db.content.findUnique({ where: { id: plain.id } }))?.deletedAt).toBeNull();
  });

  it('一括完全削除も止める', async () => {
    const busy = await db.content.create({ data: { title: '上げ中', contentTypeId: 'manga' } });
    await seedActiveUpload(db, busy.id);
    const res = await request(app)
      .post('/api/contents/batch-permanent')
      .send({ ids: [busy.id] });
    expect(res.status).toBe(409);
    expect(await db.content.count({ where: { id: busy.id } })).toBe(1);
  });
});
