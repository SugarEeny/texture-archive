// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { MAX_BOOKMARK_LIST_ITEMS } from '../helpers/bookmarkList/schema';
import { createBookmarkListItemsRouter } from './bookmarkListItems';
import { createContentsRouter } from './contents';
import { createInboxRouter } from './inbox';

// Prisma が既定で見なす変数の上限（999）を超える件数。ここを超えると P2029 で落ちたことがある
const COUNT = 1100;
const USER = 'large-contents';

// 作品・採録・契約を全部消して作り直すので専用の DB を使う
const db = createTestDb('test301.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-large-contents-'));
const app = express();
app.use(express.json());
app.use(stubAuth({ id: USER, role: 'admin' }));
app.use('/api', createContentsRouter(db, dataDir));
app.use('/api', createBookmarkListItemsRouter(db));
app.use('/api', createInboxRouter(db, dataDir));
app.use(errorHandler);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const lists: Record<string, number> = {};

async function clear() {
  await db.bookmarkList.deleteMany();
  await db.collectedPayment.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.subscriptionContract.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
}

/** 作品ごとに 1 件ずつブックマークを付け、上限まで入れたリストを作る */
async function seedFullList(contentTypeId: string) {
  const contents = await db.content.findMany({ where: { contentTypeId }, select: { id: true } });
  const targets = contents.slice(0, MAX_BOOKMARK_LIST_ITEMS);
  await db.contentBookmark.createMany({
    data: targets.map((c) => ({ contentId: c.id, userId: USER }))
  });
  const bookmarks = await db.contentBookmark.findMany({ where: { content: { contentTypeId } } });
  const list = await db.bookmarkList.create({ data: { userId: USER, name: contentTypeId } });
  await db.bookmarkListItem.createMany({
    data: bookmarks.map((b, position) => ({ listId: list.id, bookmarkId: b.id, position }))
  });
  lists[contentTypeId] = list.id;
}

beforeAll(async () => {
  await clear();
  await ensureTestUser(db, USER, 'admin');
  const { id: platformId } = await db.platform.create({
    data: { name: '大量', type: 'purchase' }
  });
  for (const id of ['manga', 'audio']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
    await db.content.createMany({
      data: range(COUNT).map((i) => ({
        title: `${id}${i}`,
        contentTypeId: id,
        platformId,
        externalId: `${id}${i}`
      }))
    });
    await seedFullList(id);
  }
  const songs = await db.content.findMany({ where: { contentTypeId: 'audio' } });
  await db.contentFile.createMany({
    data: songs.map((c) => ({ contentId: c.id, fileIndex: 0, fileName: `${c.title}.mp3` }))
  });
  // 作品と結び付く採録を COUNT 件、結び付かない採録を 1 件
  await db.collectedMetadata.createMany({
    data: [...range(COUNT).map((i) => `manga${i}`), 'alone'].map((externalId) => ({
      platformId,
      externalId,
      title: externalId,
      url: `https://example.com/${externalId}`,
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date()
    }))
  });
  await db.subscriptionContract.createMany({
    data: range(COUNT).map(() => ({
      platformId,
      amount: 500,
      cycle: 'monthly',
      startedAt: new Date('2026-01-01T00:00:00Z')
    }))
  });
  const contracts = await db.subscriptionContract.findMany({ select: { id: true } });
  await db.collectedPayment.createMany({
    data: contracts.map((c, i) => ({
      platformId,
      paymentId: `p${i}`,
      paidAt: new Date('2026-01-01T00:00:00Z'),
      paidDay: '2026-01-01',
      amount: 500,
      currency: 'JPY',
      payeeExternalId: `payee${i}`,
      payeeName: `payee${i}`,
      contractId: c.id
    }))
  });
}, 60_000);

afterAll(async () => {
  await clear();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('1,000 件を超える作品・採録の読み込み', () => {
  it('作品一覧は、読み込み済みの範囲をまとめて取り直しても落ちない', async () => {
    const res = await request(app).get(`/api/contents?pageSize=${COUNT}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(COUNT);
  });

  it('取り込み画面は、作品と結び付いた採録が増えても開ける', async () => {
    const unlinked = await request(app).get('/api/inbox/collected?linked=false');
    const linked = await request(app).get('/api/inbox/collected?linked=true');

    expect([unlinked.status, linked.status]).toEqual([200, 200]);
    expect(unlinked.body.items.map((i: { externalId: string }) => i.externalId)).toEqual(['alone']);
    expect(linked.body.counts).toMatchObject({ all: COUNT + 1, linked: COUNT, unlinked: 1 });
  });

  it('クリエイターの取り込みは、決済と結び付いた契約が増えても開ける', async () => {
    const res = await request(app).get('/api/inbox/creators');

    expect(res.status).toBe(200);
  });

  it('漫画のブックマークリストは、上限まで入れても開ける', async () => {
    const res = await request(app).get(`/api/bookmark-lists/${lists.manga}`);

    expect(res.status).toBe(200);
    expect(res.body.contents).toHaveLength(MAX_BOOKMARK_LIST_ITEMS);
  });

  it('音声のブックマークリストは、上限まで入れても曲の情報ごと開ける', async () => {
    const res = await request(app).get(`/api/bookmark-lists/${lists.audio}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(MAX_BOOKMARK_LIST_ITEMS);
    expect(res.body.files).toHaveLength(MAX_BOOKMARK_LIST_ITEMS);
  });
});
