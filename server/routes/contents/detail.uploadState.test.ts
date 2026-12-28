// @vitest-environment node
/**
 * 作品詳細 GET /contents/:id の uploadState（処理中の段階）。
 * upload_tasks / contents を無条件 deleteMany するため専用 numbered DB（test264）を使う。
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { createContentsRouter } from '../contents';
import { resetBusyContentsForTest } from '../../helpers/uploadTasks/busyContents';

const db = createTestDb('test264.db');
const NOW = new Date('2026-11-22T00:00:00Z');

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsRouter(db, '/tmp/test-data'));

let contentId: number;

async function setTask(mode: string, status: string) {
  await db.uploadTask.deleteMany();
  await db.uploadTask.create({
    data: {
      id: 'd1',
      userId: TEST_USER_ID,
      usernameSnapshot: 'tester',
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
  await ensureTestUser(db);
  await db.uploadTask.deleteMany();
  resetBusyContentsForTest();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: 'manga' }
  });
  contentId = (await db.content.create({ data: { title: '作品', contentTypeId: 'manga' } })).id;
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.content.deleteMany();
  await db.$disconnect();
});

describe('GET /contents/:id の uploadState', () => {
  it('処理中でなければ null', async () => {
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.status).toBe(200);
    expect(res.body.uploadState).toBeNull();
  });

  it('create の uploading は "uploading"', async () => {
    await setTask('create', 'uploading');
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.uploadState).toBe('uploading');
  });

  it('finalizing は "finalizing"', async () => {
    await setTask('create', 'finalizing');
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.uploadState).toBe('finalizing');
  });

  it('edit の uploading は null', async () => {
    await setTask('edit', 'uploading');
    const res = await request(app).get(`/api/contents/${contentId}`);
    expect(res.body.uploadState).toBeNull();
  });
});
