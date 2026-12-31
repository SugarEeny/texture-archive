// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { stubAuth } from '../test/stubAuth';
import { createTagsRouter } from './tags';
import { createCreatorsRouter } from './creators';
import { createPublishersRouter } from './publishers';
import { createSeriesRouter } from './series';
import { createPeopleSuggestionsRouter } from './peopleSuggestions';

// Prisma が既定で見なす変数の上限（999）を超える件数。ここを超えると P2029 で落ちたことがある。
// 少ない件数のテストでは緑のままなので、一覧を丸ごと返す口はここで件数を増やして確かめる
const COUNT = 1100;

// 全マスタを消して作り直すので専用の DB を使う
const db = createTestDb('test300.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-large-masters-'));
const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createTagsRouter(db, dataDir));
app.use('/api', createCreatorsRouter(db, dataDir));
app.use('/api', createPublishersRouter(db, dataDir));
app.use('/api', createSeriesRouter(db));
app.use('/api', createPeopleSuggestionsRouter(db));

const names = Array.from({ length: COUNT }, (_, i) => `n${String(i).padStart(4, '0')}`);

async function clear() {
  await db.tag.deleteMany();
  await db.creator.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
}

beforeAll(async () => {
  await clear();
  await db.tag.createMany({ data: names.map((title) => ({ title })) });
  await db.creator.createMany({ data: names.map((name) => ({ name })) });
  await db.publisher.createMany({ data: names.map((name) => ({ name })) });
  await db.series.createMany({ data: names.map((title) => ({ title })) });
  // 最後の 1 件に、名前順と逆の順で別名を付ける
  const last = names[COUNT - 1];
  const tag = await db.tag.findFirstOrThrow({ where: { title: last } });
  const creator = await db.creator.findFirstOrThrow({ where: { name: last } });
  const publisher = await db.publisher.findFirstOrThrow({ where: { name: last } });
  const series = await db.series.findFirstOrThrow({ where: { title: last } });
  // リンクは、登録順と逆の並び順にする
  for (const [i, url] of ['https://b.example.com', 'https://a.example.com'].entries()) {
    const data = { url, sortOrder: 1 - i };
    await db.creatorLink.create({ data: { ...data, creatorId: creator.id } });
    await db.publisherLink.create({ data: { ...data, publisherId: publisher.id } });
  }
  for (const name of ['い', 'あ']) {
    await db.tagAlias.create({ data: { name, tagId: tag.id } });
    await db.creatorAlias.create({ data: { name, creatorId: creator.id } });
    await db.publisherAlias.create({ data: { name, publisherId: publisher.id } });
    await db.seriesAlias.create({ data: { name, seriesId: series.id } });
  }
}, 60_000);

afterAll(async () => {
  await clear();
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('1,000 件を超えるマスタの一覧', () => {
  it.each([
    '/api/tags',
    '/api/creators',
    '/api/publishers',
    '/api/series',
    '/api/series-suggestions'
  ])('%s は全件を返し、別名は名前順に並ぶ', async (url) => {
    const res = await request(app).get(url);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(COUNT);
    expect(res.body[COUNT - 1].aliases).toEqual(['あ', 'い']);
  });

  it.each(['/api/creators', '/api/publishers'])('%s のリンクは決めた並び順で返す', async (url) => {
    const res = await request(app).get(url);

    expect(res.status).toBe(200);
    expect(res.body[COUNT - 1].links.map((l: { url: string }) => l.url)).toEqual([
      'https://a.example.com',
      'https://b.example.com'
    ]);
  });

  it('/api/people-suggestions は人と出版社を全件返し、別名は名前順に並ぶ', async () => {
    const res = await request(app).get('/api/people-suggestions');

    expect(res.status).toBe(200);
    for (const list of [res.body.creators, res.body.publishers]) {
      expect(list).toHaveLength(COUNT);
      expect(list[COUNT - 1].aliases).toEqual(['あ', 'い']);
    }
  });
});
