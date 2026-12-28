// @vitest-environment node
/**
 * finalize → アップロードタスク（upload_tasks）の記録のテスト。
 * 記録の判断（自分の・同じ作品のタスクだけ）と、結果イベントより先に DB へ書くこと、
 * 記録が失敗しても finalize は成功することを見る。
 * content / upload_tasks を無条件 deleteMany するため専用 numbered DB（test261）を使う。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { createContentsFinalizeRouter } from './finalize';

const db = createTestDb('test261.db');
const TASK = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5b01';
const OTHER_USER = 'finalize-rec-other';

let dataDir: string;
let app: express.Application;

const png = () =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 9, g: 9, b: 9 } } })
    .png()
    .toBuffer();

async function stage(contentId: number, files: { name: string; buf: Buffer }[]) {
  const dir = path.join(dataDir, '.staging', String(contentId), 'slot_0');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.buf);
}

async function makeContent() {
  return db.content.create({ data: { title: '作品', contentTypeId: 'manga' } });
}

async function makeTask(over: Record<string, unknown> = {}) {
  return db.uploadTask.create({
    data: {
      id: TASK,
      userId: TEST_USER_ID,
      usernameSnapshot: 'fixture',
      titleSnapshot: '作品',
      mode: 'create',
      status: 'uploading',
      fileCount: 1,
      totalBytes: 1n,
      slotsJson: '[]',
      startedAt: new Date(),
      heartbeatAt: new Date(),
      ...over
    }
  });
}

const finalize = (contentId: number, extra: Record<string, unknown> = {}) =>
  request(app)
    .post(`/api/contents/${contentId}/finalize`)
    .send({ contentTypeId: 'manga', slots: [{ contentTypeId: 'manga' }], ...extra });

const status = async () => (await db.uploadTask.findUniqueOrThrow({ where: { id: TASK } })).status;

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-rec-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));
  await db.uploadTask.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER_USER, 'user');
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.uploadTask.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('finalize の記録', () => {
  it('成功すると completed + finishedAt。作品が未確定のタスクには contentId を結ぶ', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: null });
    const res = await finalize(content.id, { uploadTaskId: TASK });
    expect(res.text).toContain('"success":true');
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: TASK } });
    expect(row).toMatchObject({
      status: 'completed',
      progress: 100,
      contentId: content.id,
      errorCode: null
    });
    expect(row.finishedAt).not.toBeNull();
    // ブックマークの付け替えが走らなければ結果は残さない
    expect(row.bookmarkResultJson).toBeNull();
  });

  it('上げ直しでブックマークが動くと、付け替えの結果がタスクに残る', async () => {
    const content = await makeContent();
    const names = ['p1.png', 'p2.png'];
    await stage(content.id, [
      { name: names[0], buf: await png() },
      { name: names[1], buf: await png() }
    ]);
    expect((await finalize(content.id)).text).toContain('"success":true');
    // 2 回目の上げ直しで消えるページ（p2）のブックマーク
    await db.contentBookmark.create({
      data: {
        contentId: content.id,
        userId: TEST_USER_ID,
        filePath: 'content.cbz',
        fileName: 'p2.png',
        fileIndex: 0,
        positionStart: 2
      }
    });
    await stage(content.id, [{ name: 'p1.png', buf: await png() }]);
    await makeTask({ contentId: content.id });
    expect((await finalize(content.id, { uploadTaskId: TASK })).text).toContain('"success":true');
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: TASK } });
    const saved = JSON.parse(row.bookmarkResultJson ?? 'null');
    expect(saved).not.toBeNull();
    expect(saved.deleted + saved.carried.sameName + saved.carried.hash).toBeGreaterThan(0);
  });

  it('失敗（PDF が 2 つ = 検証エラー）すると failed + エラーメッセージ', async () => {
    const content = await makeContent();
    await stage(content.id, [
      { name: 'a.pdf', buf: Buffer.from('x') },
      { name: 'b.pdf', buf: Buffer.from('y') }
    ]);
    await makeTask({ contentId: content.id });
    const res = await finalize(content.id, { uploadTaskId: TASK });
    expect(res.text).toContain('"success":false');
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: TASK } });
    expect(row.status).toBe('failed');
    expect(row.errorMessage).toBeTruthy();
    expect(row.finishedAt).not.toBeNull();
  });

  it('結果のイベントをクライアントが受け取った時点で、DB は既に終了状態になっている', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: content.id });
    // 書き込みを遅らせ、順序が逆なら結果の行の方が先に届くようにする
    const original = db.uploadTask.updateMany.bind(db.uploadTask);
    vi.spyOn(db.uploadTask, 'updateMany').mockImplementation(((args: never) =>
      new Promise((r) => setTimeout(r, 80)).then(() =>
        original(args)
      )) as unknown as typeof db.uploadTask.updateMany);
    const server = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', () => r()));
    try {
      const { port } = server.address() as AddressInfo;
      const statusAtResult = await new Promise<string>((resolve, reject) => {
        const body = JSON.stringify({
          contentTypeId: 'manga',
          slots: [{ contentTypeId: 'manga' }],
          uploadTaskId: TASK
        });
        const req = http.request(
          {
            host: '127.0.0.1',
            port,
            path: `/api/contents/${content.id}/finalize`,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(body)
            }
          },
          (res) => {
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              if (chunk.includes('"type":"result"')) {
                // 結果の行が届いた直後に引く。書く順序が逆なら finalizing のまま見える
                void status().then(resolve, reject);
              }
            });
          }
        );
        req.on('error', reject);
        req.end(body);
      });
      expect(statusAtResult).toBe('completed');
    } finally {
      server.close();
    }
  });

  it('uploadTaskId が無ければタスクには触れない', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: content.id });
    await finalize(content.id);
    expect(await status()).toBe('uploading');
  });

  it('他人のタスクは記録しない（finalize 自体は成功）', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: content.id, userId: OTHER_USER });
    const res = await finalize(content.id, { uploadTaskId: TASK });
    expect(res.text).toContain('"success":true');
    expect(await status()).toBe('uploading');
  });

  it('別の作品のタスクは記録しない', async () => {
    const content = await makeContent();
    const another = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: another.id });
    await finalize(content.id, { uploadTaskId: TASK });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: TASK } });
    expect(row).toMatchObject({ status: 'uploading', contentId: another.id });
  });

  it('存在しない id・文字列でない値でも finalize は成功する', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    const res = await finalize(content.id, { uploadTaskId: 12345 });
    expect(res.text).toContain('"success":true');
    const content2 = await makeContent();
    await stage(content2.id, [{ name: '1.png', buf: await png() }]);
    const res2 = await finalize(content2.id, { uploadTaskId: 'no-such-task' });
    expect(res2.text).toContain('"success":true');
  });

  it('記録の DB 書き込みが失敗しても finalize は成功する', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: content.id });
    vi.spyOn(db.uploadTask, 'updateMany').mockRejectedValue(new Error('db down'));
    const res = await finalize(content.id, { uploadTaskId: TASK });
    expect(res.text).toContain('"success":true');
    expect(await status()).toBe('uploading');
  });

  it('再 finalize（失敗後の再試行）でも finalizing → completed に進める', async () => {
    const content = await makeContent();
    await stage(content.id, [{ name: '1.png', buf: await png() }]);
    await makeTask({ contentId: content.id, status: 'failed', finishedAt: new Date() });
    await finalize(content.id, { uploadTaskId: TASK });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: TASK } });
    expect(row.status).toBe('completed');
  });
});
