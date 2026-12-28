// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as path from 'path';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentsProgressRouter } from './progress';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test4.db');
const db = createDb(`file:${testDbPath}`);

let app: express.Application;

async function setupContent(opts: { deletedAt?: Date } = {}): Promise<number> {
  const content = await db.content.create({
    data: {
      title: 'テストコンテンツ',
      contentTypeId: 'manga',
      ...(opts.deletedAt ? { deletedAt: opts.deletedAt } : {})
    }
  });
  return content.id;
}

/**
 * 格納されている生の文字列を読む。`CAST(... AS TEXT)` が要る — 素で SELECT すると
 * Prisma が Date へ変換し、ミリ秒同士の一致判定が参照比較になってしまう
 */
async function readStamps(id: number): Promise<{ updatedAt: string; accessedAt: string | null }> {
  const rows = await db.$queryRaw<{ ua: string; aa: string | null }[]>`
    SELECT CAST(updated_at AS TEXT) AS ua, CAST(accessed_at AS TEXT) AS aa
    FROM contents WHERE id = ${id}`;
  return { updatedAt: rows[0].ua, accessedAt: rows[0].aa };
}

beforeEach(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  await db.contentProgress.deleteMany();
  await db.content.deleteMany();

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'novel' },
    create: { id: 'novel', name: 'novel' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: 'video' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: 'image' },
    update: {}
  });

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsProgressRouter(db));
  app.use(errorHandler);
});

afterEach(async () => {
  await db.contentProgress.deleteMany();
  await db.content.deleteMany();
});

describe('PUT /api/contents/:id/progress', () => {
  it('新規 upsert: position が保存され isFinished=false', async () => {
    const id = await setupContent();
    const res = await request(app).put(`/api/contents/${id}/progress`).send({ page: 5 });

    expect(res.status).toBe(200);
    expect(res.body.position).toBe(5);
    expect(res.body.isFinished).toBe(false);
    expect(res.body.contentId).toBe(id);

    const count = await db.contentProgress.count({ where: { contentId: id } });
    expect(count).toBe(1);
  });

  it('既存 update: 2 回 PUT しても DB の件数は 1 件のまま', async () => {
    const id = await setupContent();
    await request(app).put(`/api/contents/${id}/progress`).send({ page: 5 });
    const res = await request(app).put(`/api/contents/${id}/progress`).send({ page: 12 });

    expect(res.status).toBe(200);
    expect(res.body.position).toBe(12);

    const count = await db.contentProgress.count({ where: { contentId: id } });
    expect(count).toBe(1);
  });

  it('isFinished true を同時送信すると保存される', async () => {
    const id = await setupContent();
    const res = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 30, isFinished: true });

    expect(res.status).toBe(200);
    expect(res.body.isFinished).toBe(true);
  });

  it('isFinished 省略時は既存値を保持する', async () => {
    const id = await setupContent();
    await request(app).put(`/api/contents/${id}/progress`).send({ page: 30, isFinished: true });
    const res = await request(app).put(`/api/contents/${id}/progress`).send({ page: 31 });

    expect(res.status).toBe(200);
    expect(res.body.isFinished).toBe(true);
    expect(res.body.position).toBe(31);
  });

  it('accessedAt を更新するが updatedAt は動かさない', async () => {
    // updatedAt が動くと page.ts の ETag と mediaApi の ?v= が変わり、
    // 作品を開くたびに全ページのブラウザキャッシュが無効化される
    const id = await setupContent();
    const before = await readStamps(id);
    expect(before.accessedAt).toBeNull();

    await request(app).put(`/api/contents/${id}/progress`).send({ page: 3 }).expect(200);

    const after = await readStamps(id);
    expect(after.accessedAt).not.toBeNull();
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it('存在しない id → 404', async () => {
    const res = await request(app).put('/api/contents/99999/progress').send({ page: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Content not found');
  });

  it('deletedAt セット → 404', async () => {
    const id = await setupContent({ deletedAt: new Date() });
    const res = await request(app).put(`/api/contents/${id}/progress`).send({ page: 1 });
    expect(res.status).toBe(404);
  });

  it('NaN id → 400 "Invalid id"', async () => {
    const res = await request(app).put('/api/contents/abc/progress').send({ page: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid id');
  });

  it('page が非整数 → 400 "Invalid page"', async () => {
    const id = await setupContent();
    const res1 = await request(app).put(`/api/contents/${id}/progress`).send({ page: 1.5 });
    expect(res1.status).toBe(400);
    expect(res1.body.error).toBe('Invalid page');

    const res2 = await request(app).put(`/api/contents/${id}/progress`).send({ page: 'x' });
    expect(res2.status).toBe(400);

    const res3 = await request(app).put(`/api/contents/${id}/progress`).send({});
    expect(res3.status).toBe(400);
  });

  it('isFinished が boolean でない → 400 "Invalid isFinished"', async () => {
    const id = await setupContent();
    const res = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 1, isFinished: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid isFinished');
  });
});

describe('PUT /api/contents/:id/progress の image 集約（fileIndex=0 単一レコード）', () => {
  // image（1画像=1ファイル）の進捗は manga/cg と同様に fileIndex=0 の単一レコードへ集約する。
  // resolvePageAnchor はページ別 fileIndex を返すが、progress ではそれを 0 に寄せる仕様。
  async function setupImage(): Promise<number> {
    const content = await db.content.create({
      data: { title: 'テスト画像作品', contentTypeId: 'image', path: 'test/image1' }
    });
    for (let i = 0; i < 3; i++) {
      await db.contentFile.create({
        data: {
          contentId: content.id,
          fileIndex: i,
          fileName: `0${i + 1}.png`,
          length: null
        }
      });
    }
    return content.id;
  }

  it('image: ページ2を保存しても fileIndex=0 の 1 レコードに集約される', async () => {
    const id = await setupImage();
    const res = await request(app).put(`/api/contents/${id}/progress`).send({ page: 2 });

    expect(res.status).toBe(200);
    expect(res.body.fileIndex).toBe(0);
    expect(res.body.position).toBe(2);

    const count = await db.contentProgress.count({ where: { contentId: id } });
    expect(count).toBe(1);
  });

  it('image: 後方→先頭に戻ると最新ページが勝ち、レコードは増えない（再開位置ズレ回帰防止）', async () => {
    const id = await setupImage();
    await request(app).put(`/api/contents/${id}/progress`).send({ page: 3 });
    const res = await request(app).put(`/api/contents/${id}/progress`).send({ page: 1 });

    expect(res.status).toBe(200);
    expect(res.body.fileIndex).toBe(0);
    expect(res.body.position).toBe(1);

    const count = await db.contentProgress.count({ where: { contentId: id } });
    expect(count).toBe(1);
  });
});

describe('PUT /api/contents/:id/progress の totalLength（novel の総文字数 write-once）', () => {
  async function setupWithFile(
    contentTypeId: 'novel' | 'video',
    fileLength: number | null
  ): Promise<number> {
    const content = await db.content.create({
      data: { title: 'テスト本文', contentTypeId, path: 'test/doc1' }
    });
    await db.contentFile.create({
      data: { contentId: content.id, fileIndex: 0, fileName: '本文.txt', length: fileLength }
    });
    return content.id;
  }

  async function fileLengthOf(contentId: number): Promise<number | null> {
    const cf = await db.contentFile.findUnique({
      where: { contentId_fileIndex: { contentId, fileIndex: 0 } }
    });
    return cf?.length ?? null;
  }

  it('novel: 初回 PUT で ContentFile.length が設定される', async () => {
    const id = await setupWithFile('novel', null);
    const res = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 120, totalLength: 5000 });

    expect(res.status).toBe(200);
    expect(res.body.position).toBe(120);
    expect(await fileLengthOf(id)).toBe(5000);
  });

  it('novel: 既に length がある場合は上書きしない（write-once）', async () => {
    const id = await setupWithFile('novel', 5000);
    const res = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 200, totalLength: 9999 });

    expect(res.status).toBe(200);
    expect(await fileLengthOf(id)).toBe(5000);
  });

  it('novel: 不正な totalLength（0 / 非整数）は無視して 200', async () => {
    const id = await setupWithFile('novel', null);
    const res1 = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 1, totalLength: 0 });
    expect(res1.status).toBe(200);
    expect(await fileLengthOf(id)).toBeNull();

    const res2 = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 1, totalLength: 1.5 });
    expect(res2.status).toBe(200);
    expect(await fileLengthOf(id)).toBeNull();
  });

  it('video では totalLength は無視される', async () => {
    const id = await setupWithFile('video', null);
    const res = await request(app)
      .put(`/api/contents/${id}/progress`)
      .send({ page: 10, totalLength: 5000 });

    expect(res.status).toBe(200);
    expect(await fileLengthOf(id)).toBeNull();
  });
});

// ────────────────────────────────────────────
// ユーザー単位のスコープ（方式A）
// ────────────────────────────────────────────

describe('進捗のユーザースコープ', () => {
  const OTHER_USER_ID = 'other-user-progress';

  const otherApp = () => {
    const a = express();
    a.use(express.json());
    a.use(stubAuth({ id: OTHER_USER_ID, username: 'other' }));
    a.use('/api', createContentsProgressRouter(db));
    a.use(errorHandler);
    return a;
  };

  beforeEach(async () => {
    await ensureTestUser(db, OTHER_USER_ID);
  });

  it('同じ作品・同じ fileIndex でもユーザーごとに別レコードになる', async () => {
    const id = await setupContent();

    await request(app).put(`/api/contents/${id}/progress`).send({ page: 10 });
    await request(otherApp()).put(`/api/contents/${id}/progress`).send({ page: 99 });

    const mine = await db.contentProgress.findFirst({
      where: { contentId: id, userId: TEST_USER_ID }
    });
    const theirs = await db.contentProgress.findFirst({
      where: { contentId: id, userId: OTHER_USER_ID }
    });
    expect(mine?.position).toBe(10);
    expect(theirs?.position).toBe(99);
    expect(await db.contentProgress.count({ where: { contentId: id } })).toBe(2);
  });

  // 一覧・詳細は contentListInclude / contentDetailInclude の where で絞るため、
  // ここでは「他ユーザーが読んでも自分の行は作られない」ことを保証する
  it('他ユーザーが読んでも自分の進捗行は作られない', async () => {
    const id = await setupContent();
    await request(otherApp()).put(`/api/contents/${id}/progress`).send({ page: 42 });

    const mine = await db.contentProgress.findFirst({
      where: { contentId: id, userId: TEST_USER_ID }
    });
    expect(mine).toBeNull();
  });

  it('自分の進捗の更新は他ユーザーの進捗を書き換えない', async () => {
    const id = await setupContent();
    await request(otherApp()).put(`/api/contents/${id}/progress`).send({ page: 42 });
    await request(app).put(`/api/contents/${id}/progress`).send({ page: 7 });

    const theirs = await db.contentProgress.findFirst({
      where: { contentId: id, userId: OTHER_USER_ID }
    });
    expect(theirs?.position).toBe(42);
  });
});
