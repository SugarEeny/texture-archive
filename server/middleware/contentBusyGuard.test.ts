// @vitest-environment node
/**
 * アップロード中・finalize 中の作品の読み取りを 409 で止めるガードの契約テスト。
 * upload_tasks を無条件 deleteMany するため専用 numbered DB（test263）を使う。
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../test/createTestApp';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from './errorHandler';
import { createContentBusyGuard } from './contentBusyGuard';
import { resetBusyContentsForTest } from '../helpers/uploadTasks/busyContents';

const db = createTestDb('test263.db');
const NOW = new Date('2026-11-22T00:00:00Z');
const owner = { id: 'guard-user', username: 'guard', role: 'user' };
const admin = { id: 'guard-admin', username: 'root', role: 'admin' };
const MESSAGE = 'アップロード中のため開けません';

let contentId: number;

function appAs(user: { id: string; username: string; role: string }) {
  const app = express();
  app.use(express.json());
  app.use(stubAuth(user));
  app.use('/api/contents/:id', createContentBusyGuard(db));
  app.all('/api/contents/:id', (_req, res) => res.json({ ok: true }));
  app.all('/api/contents/:id/thumbnail', (_req, res) => res.json({ ok: true }));
  app.all('/api/contents/:id/thumbnail/x', (_req, res) => res.json({ ok: true }));
  app.all('/api/contents/:id/pages/:n', (_req, res) => res.json({ ok: true }));
  app.all('/api/contents/count', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return app;
}

async function setTask(mode: string, status: string, id = 'g1') {
  await db.uploadTask.deleteMany();
  await db.uploadTask.create({
    data: {
      id,
      userId: owner.id,
      usernameSnapshot: owner.username,
      contentId,
      titleSnapshot: 't',
      mode,
      status,
      fileCount: 1,
      totalBytes: 1n,
      slotsJson: '[]',
      startedAt: NOW,
      heartbeatAt: NOW
    }
  });
  resetBusyContentsForTest();
}

beforeEach(async () => {
  await db.uploadTask.deleteMany();
  resetBusyContentsForTest();
  for (const u of [owner, admin]) {
    await db.user.upsert({
      where: { id: u.id },
      update: {},
      create: { id: u.id, username: u.username, passwordHash: 'x' }
    });
  }
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: 'manga' }
  });
  contentId = (await db.content.create({ data: { title: '作品', contentTypeId: 'manga' } })).id;
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.content.deleteMany({ where: { id: contentId } });
  await db.$disconnect();
});

describe('createContentBusyGuard', () => {
  it('create 中は GET / HEAD と配下も 409（本文は { error }）', async () => {
    await setTask('create', 'uploading');
    const app = appAs(owner);
    const res = await request(app).get(`/api/contents/${contentId}/pages/1`);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: MESSAGE });
    expect((await request(app).head(`/api/contents/${contentId}/pages/1`)).status).toBe(409);
    expect((await request(app).get(`/api/contents/${contentId}/pages/1`)).status).toBe(409);
  });

  it('処理中でも本体の GET / HEAD は通る（クエリ・末尾スラッシュ付きも）', async () => {
    await setTask('create', 'finalizing');
    const app = appAs(owner);
    const base = `/api/contents/${contentId}`;
    for (const url of [base, `${base}?x=1`, `${base}/`]) {
      expect((await request(app).get(url)).status, url).toBe(200);
      expect((await request(app).head(url)).status, url).toBe(200);
    }
  });

  it('本体以外の配下は 409（/thumbnail・pages も）', async () => {
    // サムネの GET は /api/media/:id/thumbnail が配る（このガードの外）。
    // /api/contents/:id/thumbnail には GET が無いので、通す理由が無い
    await setTask('create', 'uploading');
    const app = appAs(owner);
    const base = `/api/contents/${contentId}`;
    expect((await request(app).get(`${base}/thumbnail`)).status).toBe(409);
    expect((await request(app).get(`${base}/thumbnail/x`)).status).toBe(409);
    expect((await request(app).get(`${base}/pages/1?x=1`)).status).toBe(409);
  });

  it('PUT / POST / DELETE は止めない', async () => {
    await setTask('create', 'finalizing');
    const app = appAs(owner);
    expect((await request(app).put(`/api/contents/${contentId}`).send({})).status).toBe(200);
    expect((await request(app).post(`/api/contents/${contentId}`).send({})).status).toBe(200);
    expect((await request(app).delete(`/api/contents/${contentId}`)).status).toBe(200);
  });

  it('edit は uploading では通り、finalizing で 409', async () => {
    await setTask('edit', 'uploading');
    expect((await request(appAs(owner)).get(`/api/contents/${contentId}`)).status).toBe(200);
    await setTask('edit', 'finalizing');
    expect((await request(appAs(owner)).get(`/api/contents/${contentId}/pages/1`)).status).toBe(
      409
    );
  });

  it('completed / failed は通る', async () => {
    for (const status of ['completed', 'failed']) {
      await setTask('create', status);
      expect((await request(appAs(owner)).get(`/api/contents/${contentId}`)).status).toBe(200);
    }
  });

  it('admin でも 409', async () => {
    await setTask('create', 'queued');
    expect((await request(appAs(admin)).get(`/api/contents/${contentId}/pages/1`)).status).toBe(
      409
    );
  });

  it('id が整数でないパスと、別の作品は素通し', async () => {
    await setTask('create', 'uploading');
    const app = appAs(owner);
    expect((await request(app).get('/api/contents/count')).status).toBe(200);
    expect((await request(app).get(`/api/contents/${contentId + 1000}`)).status).toBe(200);
  });
});
