// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createDuplicatesRouter } from '../duplicates';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

const testDbPath = path.resolve(__dirname, '../../../prisma/test112.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;

async function makeWork(name: string, bytes: number): Promise<number> {
  const c = await db.content.create({
    data: { title: name, contentTypeId: 'manga', path: `contents/other/${name}` }
  });
  const dir = path.join(dataDir, `contents/other/${name}`);
  fs.mkdirSync(path.join(dir, '.meta'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.meta', 'thumbnail.webp'), 'thumb');
  fs.writeFileSync(path.join(dir, 'book.cbz'), 'x');
  await db.contentFile.create({
    data: {
      contentId: c.id,
      fileIndex: 0,
      fileName: 'book.cbz',
      fileSize: BigInt(bytes),
      length: 20
    }
  });
  return c.id;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-fs-route-'));
  await ensureTestUser(db);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createDuplicatesRouter(db, dataDir, new BackgroundTaskRegistry()));
  app.use(errorHandler);

  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

const body = (borrowerId: number, lenderId: number) => ({
  borrowerId,
  lenderId,
  progress: 'transfer' as const,
  bookmarks: 'transfer' as const
});

describe('POST /api/duplicates/file-source/preview', () => {
  it('削減量と移送件数を返す', async () => {
    const b = await makeWork('b', 5000);
    const l = await makeWork('l', 8000);
    const res = await request(app)
      .post('/api/duplicates/file-source/preview')
      .send({ borrowerId: b, lenderId: l });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, freedBytes: 5000, fileCount: 1 });
  });

  it('通らない組み合わせは理由つきで ok:false を返す（下見なので 200）', async () => {
    const a = await makeWork('a', 100);
    const res = await request(app)
      .post('/api/duplicates/file-source/preview')
      .send({ borrowerId: a, lenderId: a });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.reason).toBe('same-content');
  });

  it('知らないキーを混ぜたら 400', async () => {
    const b = await makeWork('b', 100);
    const l = await makeWork('l', 100);
    const res = await request(app)
      .post('/api/duplicates/file-source/preview')
      .send({ borrowerId: b, lenderId: l, dryRun: true });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/duplicates/file-source', () => {
  it('実体を寄せる', async () => {
    const b = await makeWork('b', 5000);
    const l = await makeWork('l', 8000);
    const res = await request(app).post('/api/duplicates/file-source').send(body(b, l));
    expect(res.status).toBe(200);
    expect(res.body.freedBytes).toBe(5000);

    const after = await db.content.findUnique({ where: { id: b } });
    expect(after!.fileSourceContentId).toBe(l);
    expect(fs.existsSync(path.join(dataDir, 'contents/other/b', 'book.cbz'))).toBe(false);
    expect(fs.existsSync(path.join(dataDir, 'contents/other/b', '.meta', 'thumbnail.webp'))).toBe(
      true
    );
  });

  it('通らない組み合わせは 409（本実行なのでエラーにする）', async () => {
    const a = await makeWork('a', 100);
    const res = await request(app).post('/api/duplicates/file-source').send(body(a, a));
    expect(res.status).toBe(409);
    expect(res.body.reason).toBe('same-content');
  });

  it('進捗の扱いを指定しないと 400（既定値を持たせない）', async () => {
    // A の fileIndex 3 と B の fileIndex 3 が同じ中身とは限らないので、
    // 画面で選ばせた結果が必ず届くようにする
    const b = await makeWork('b', 100);
    const l = await makeWork('l', 100);
    const res = await request(app)
      .post('/api/duplicates/file-source')
      .send({ borrowerId: b, lenderId: l });
    expect(res.status).toBe(400);
  });

  it('寄せた後は貸し元を削除できない', async () => {
    const b = await makeWork('b', 100);
    const l = await makeWork('l', 100);
    await request(app).post('/api/duplicates/file-source').send(body(b, l));
    // 貸し元の物理削除は FK の Restrict で止まる
    await expect(db.content.delete({ where: { id: l } })).rejects.toMatchObject({ code: 'P2003' });
  });
});
