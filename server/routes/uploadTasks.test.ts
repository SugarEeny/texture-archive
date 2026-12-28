// @vitest-environment node
/**
 * /api/upload-tasks の契約テスト。中身の判断は helpers/uploadTasks 側のテストが持つので、
 * ここは認可（一般ユーザーは自分だけ・admin は全員）・入力検証・冪等・放置の締めの配線を見る。
 * upload_tasks を無条件 deleteMany するため専用 numbered DB（test260）を使う。
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { defaultAppSettings } from '../helpers/appSettings/defaults';
import { writeAppSettings } from '../helpers/appSettings/store';
import { createUploadTasksRouter } from './uploadTasks';

const db = createTestDb('test260.db');
const ID_A = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a01';
const ID_B = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a02';
const ID_C = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a03';
const alice = { id: 'rt-alice', username: 'alice', role: 'user' };
const bob = { id: 'rt-bob', username: 'bob', role: 'user' };
const admin = { id: 'rt-admin', username: 'root', role: 'admin' };

let dataDir: string;

function appAs(user: { id: string; username: string; role: string }) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth(user));
  app.use('/api', createUploadTasksRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

const body = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: '作品',
  contentTypeId: 'manga',
  mode: 'create',
  slots: [{ type: 'main', label: null, files: [{ name: 'a.cbz', size: 10 }], omittedCount: 0 }],
  startedAt: new Date().toISOString(),
  ...over
});

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-upload-tasks-route-'));
  await db.uploadTask.deleteMany();
  for (const u of [alice, bob, admin]) {
    await db.user.upsert({
      where: { id: u.id },
      update: {},
      create: { id: u.id, username: u.username, passwordHash: 'x', role: u.role }
    });
  }
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.$disconnect();
});

describe('POST /api/upload-tasks', () => {
  it('作成すると 201 で DTO を返し、同じ id の再送は 200 で同じ行', async () => {
    const app = appAs(admin);
    const first = await request(app).post('/api/upload-tasks').send(body(ID_A));
    expect(first.status).toBe(201);
    expect(first.body.task).toMatchObject({ id: ID_A, status: 'queued', username: 'root' });
    const again = await request(app).post('/api/upload-tasks').send(body(ID_A));
    expect(again.status).toBe(200);
    expect(await db.uploadTask.count()).toBe(1);
  });

  it('他人の同じ id は 409', async () => {
    await request(appAs(alice)).post('/api/upload-tasks').send(body(ID_A));
    const res = await request(appAs(bob)).post('/api/upload-tasks').send(body(ID_A));
    expect(res.status).toBe(409);
  });

  it('不正な body は 400', async () => {
    const res = await request(appAs(admin)).post('/api/upload-tasks').send(body('not-uuid'));
    expect(res.status).toBe(400);
  });

  it('設定の保持日数より古い終了済みの履歴を作成時に消す', async () => {
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      uploads: { ...defaultAppSettings.uploads, taskHistoryRetentionDays: 7 }
    });
    const day = 24 * 60 * 60 * 1000;
    const base = {
      userId: admin.id,
      usernameSnapshot: 'root',
      titleSnapshot: 't',
      mode: 'create',
      status: 'completed',
      fileCount: 1,
      totalBytes: 1n,
      slotsJson: '[]',
      startedAt: new Date(),
      heartbeatAt: new Date()
    };
    await db.uploadTask.create({
      data: { ...base, id: 'old', finishedAt: new Date(Date.now() - 8 * day) }
    });
    await db.uploadTask.create({
      data: { ...base, id: 'new', finishedAt: new Date(Date.now() - 6 * day) }
    });
    await request(appAs(admin)).post('/api/upload-tasks').send(body(ID_A));
    const ids = (await db.uploadTask.findMany({ select: { id: true } })).map((r) => r.id).sort();
    expect(ids).toEqual(['new', ID_A].sort());
  });
});

describe('POST /api/upload-tasks/:id/events', () => {
  it('遷移を適用して applied=true と最新の DTO を返す', async () => {
    const app = appAs(admin);
    await request(app).post('/api/upload-tasks').send(body(ID_A));
    const res = await request(app)
      .post(`/api/upload-tasks/${ID_A}/events`)
      .send({ type: 'started' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ applied: true, task: { status: 'uploading' } });
  });

  it('受け付けない遷移も 200（applied=false）', async () => {
    const app = appAs(admin);
    await request(app).post('/api/upload-tasks').send(body(ID_A));
    await db.uploadTask.update({ where: { id: ID_A }, data: { status: 'finalizing' } });
    const res = await request(app)
      .post(`/api/upload-tasks/${ID_A}/events`)
      .send({ type: 'cancelled' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ applied: false, task: { status: 'finalizing' } });
  });

  it('存在しない id は 404、finalize_* や不正な型は 400', async () => {
    const app = appAs(admin);
    expect(
      (await request(app).post(`/api/upload-tasks/${ID_B}/events`).send({ type: 'started' })).status
    ).toBe(404);
    await request(app).post('/api/upload-tasks').send(body(ID_A));
    expect(
      (
        await request(app)
          .post(`/api/upload-tasks/${ID_A}/events`)
          .send({ type: 'finalize_succeeded' })
      ).status
    ).toBe(400);
  });

  it('一般ユーザーは他人の行へ書けない（404）', async () => {
    await request(appAs(alice)).post('/api/upload-tasks').send(body(ID_A));
    const res = await request(appAs(bob))
      .post(`/api/upload-tasks/${ID_A}/events`)
      .send({ type: 'cancelled' });
    expect(res.status).toBe(404);
    expect((await db.uploadTask.findUniqueOrThrow({ where: { id: ID_A } })).status).toBe('queued');
  });
});

describe('GET /api/upload-tasks', () => {
  async function seedTwoUsers() {
    await request(appAs(alice)).post('/api/upload-tasks').send(body(ID_A));
    await request(appAs(bob)).post('/api/upload-tasks').send(body(ID_B));
    await request(appAs(bob)).post(`/api/upload-tasks/${ID_B}/events`).send({ type: 'cancelled' });
  }

  it('一般ユーザーは自分の分だけ。userId クエリは無視する', async () => {
    await seedTwoUsers();
    const mine = await request(appAs(alice)).get(`/api/upload-tasks?scope=active&userId=${bob.id}`);
    expect(mine.body.tasks.map((t: { id: string }) => t.id)).toEqual([ID_A]);
    const hist = await request(appAs(alice)).get(
      `/api/upload-tasks?scope=history&userId=${bob.id}`
    );
    expect(hist.body.tasks).toEqual([]);
  });

  it('admin は全員分を見え、userId で絞れる', async () => {
    await seedTwoUsers();
    const app = appAs(admin);
    const active = await request(app).get('/api/upload-tasks?scope=active');
    expect(active.body.tasks.map((t: { id: string }) => t.id)).toEqual([ID_A]);
    const hist = await request(app).get('/api/upload-tasks?scope=history');
    expect(hist.body.tasks.map((t: { id: string }) => t.id)).toEqual([ID_B]);
    const onlyAlice = await request(app).get(`/api/upload-tasks?scope=history&userId=${alice.id}`);
    expect(onlyAlice.body.tasks).toEqual([]);
  });

  it('履歴は limit とカーソルでページングし、counts を返す', async () => {
    for (const [i, id] of [ID_A, ID_B, ID_C].entries()) {
      await db.uploadTask.create({
        data: {
          id,
          userId: admin.id,
          usernameSnapshot: 'root',
          titleSnapshot: 't',
          mode: 'create',
          status: i === 0 ? 'failed' : 'completed',
          fileCount: 1,
          totalBytes: 1n,
          slotsJson: '[]',
          startedAt: new Date(),
          heartbeatAt: new Date(),
          finishedAt: new Date(1_000_000 + i * 1000)
        }
      });
    }
    const app = appAs(admin);
    const p1 = await request(app).get('/api/upload-tasks?scope=history&limit=2');
    expect(p1.body.tasks.map((t: { id: string }) => t.id)).toEqual([ID_C, ID_B]);
    expect(p1.body.counts).toEqual({ all: 3, completed: 2, failed: 1, cancelled: 0 });
    const p2 = await request(app).get(
      `/api/upload-tasks?scope=history&limit=2&cursor=${p1.body.nextCursor}`
    );
    expect(p2.body.tasks.map((t: { id: string }) => t.id)).toEqual([ID_A]);
    expect(p2.body.nextCursor).toBeNull();
  });

  it('冒頭で放置の締めを実行する（24 時間途絶の行は failed / abandoned で履歴へ）', async () => {
    await request(appAs(alice)).post('/api/upload-tasks').send(body(ID_A));
    await db.uploadTask.update({
      where: { id: ID_A },
      data: { heartbeatAt: new Date(Date.now() - 25 * 60 * 60 * 1000) }
    });
    const active = await request(appAs(alice)).get('/api/upload-tasks?scope=active');
    expect(active.body.tasks).toEqual([]);
    const hist = await request(appAs(alice)).get('/api/upload-tasks?scope=history');
    expect(hist.body.tasks[0]).toMatchObject({
      id: ID_A,
      status: 'failed',
      errorCode: 'abandoned'
    });
  });

  it('不正なクエリ・カーソルは 400', async () => {
    const app = appAs(admin);
    expect((await request(app).get('/api/upload-tasks?scope=nope')).status).toBe(400);
    expect((await request(app).get('/api/upload-tasks?limit=1000')).status).toBe(400);
    expect((await request(app).get('/api/upload-tasks?scope=history&cursor=zzz')).status).toBe(400);
  });
});
