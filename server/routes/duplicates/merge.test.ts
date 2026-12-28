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

const testDbPath = path.resolve(__dirname, '../../../prisma/test114.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;

async function makeWork(name: string, over: Record<string, unknown> = {}): Promise<number> {
  const c = await db.content.create({
    data: { title: name, contentTypeId: 'manga', path: `contents/other/${name}`, ...over }
  });
  const dir = path.join(dataDir, `contents/other/${name}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'book.cbz'), 'x');
  return c.id;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-merge-route-'));
  await ensureTestUser(db);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createDuplicatesRouter(db, dataDir, new BackgroundTaskRegistry()));
  app.use(errorHandler);

  await db.viewSession.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('POST /api/duplicates/merge/preview', () => {
  it('差分と影響件数を返す', async () => {
    const keep = await makeWork('k', { score: 3 });
    const drop = await makeWork('d', { score: 5 });
    const res = await request(app)
      .post('/api/duplicates/merge/preview')
      .send({ keepId: keep, dropId: drop });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.diff.find((f: { key: string }) => f.key === 'score').same).toBe(false);
    expect(res.body.counts).toBeDefined();
  });

  it('通らない組み合わせは 200 + ok:false（判断材料を返す）', async () => {
    const a = await makeWork('a');
    const res = await request(app)
      .post('/api/duplicates/merge/preview')
      .send({ keepId: a, dropId: a });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
  });
});

describe('POST /api/duplicates/merge', () => {
  it('採用指定に従ってまとめる', async () => {
    const keep = await makeWork('k', { score: 3 });
    const drop = await makeWork('d', { score: 5 });
    const res = await request(app)
      .post('/api/duplicates/merge')
      .send({ keepId: keep, dropId: drop, adopt: { score: 'drop' } });
    expect(res.status).toBe(200);

    expect(await db.content.count({ where: { id: drop } })).toBe(0);
    expect((await db.content.findUnique({ where: { id: keep } }))!.score).toBe(5);
    expect(fs.existsSync(path.join(dataDir, 'contents/other/d'))).toBe(false);
  });

  it('adopt を省略しても通る（残す側の値を保つ）', async () => {
    const keep = await makeWork('k', { score: 3 });
    const drop = await makeWork('d', { score: 5 });
    const res = await request(app)
      .post('/api/duplicates/merge')
      .send({ keepId: keep, dropId: drop });
    expect(res.status).toBe(200);
    expect((await db.content.findUnique({ where: { id: keep } }))!.score).toBe(3);
  });

  it('通らない組み合わせは 409', async () => {
    const a = await makeWork('a');
    const res = await request(app).post('/api/duplicates/merge').send({ keepId: a, dropId: a });
    expect(res.status).toBe(409);
  });

  it('実体を貸している作品は消せない', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const borrower = await makeWork('b');
    await db.content.update({ where: { id: borrower }, data: { fileSourceContentId: drop } });

    const res = await request(app)
      .post('/api/duplicates/merge')
      .send({ keepId: keep, dropId: drop });
    expect(res.status).toBe(409);
    expect(await db.content.count({ where: { id: drop } })).toBe(1);
  });

  it('消える側のアップロードが終わっていなければ 409', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    await db.uploadTask.deleteMany();
    await db.uploadTask.create({
      data: {
        id: 'merge-active',
        userId: await ensureTestUser(db),
        usernameSnapshot: 'fixture',
        contentId: drop,
        titleSnapshot: 't',
        mode: 'edit',
        status: 'finalizing',
        fileCount: 1,
        totalBytes: 1n,
        slotsJson: '[]',
        startedAt: new Date(),
        heartbeatAt: new Date()
      }
    });

    const res = await request(app)
      .post('/api/duplicates/merge')
      .send({ keepId: keep, dropId: drop });
    expect(res.status).toBe(409);
    expect(await db.content.count({ where: { id: drop } })).toBe(1);
    await db.uploadTask.deleteMany();
  });

  it('知らないキーを混ぜたら 400', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const res = await request(app)
      .post('/api/duplicates/merge')
      .send({ keepId: keep, dropId: drop, force: true });
    expect(res.status).toBe(400);
  });

  it('採用の値が不正なら 400', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const res = await request(app)
      .post('/api/duplicates/merge')
      .send({ keepId: keep, dropId: drop, adopt: { score: 'whatever' } });
    expect(res.status).toBe(400);
  });
});
