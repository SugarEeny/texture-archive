// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { stubAuth } from '../test/stubAuth';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import { createTagCategoriesRouter } from './tagCategories';

// tag / tagCategory を `deleteMany`（前置詞つき）する上、共有 test.db では
// 他ファイルの tag / tagCategory 全消しに巻き込まれて件数アサーションが壊れる。
// 専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test78.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createTagCategoriesRouter(db));

const TEST_PREFIX = '__tagcat_test__';

async function cleanupTestData() {
  await db.tag.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
  await db.tagCategory.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
}

beforeEach(cleanupTestData);
afterEach(cleanupTestData);

describe('GET /api/tag-categories', () => {
  it('カテゴリーが0件のとき空配列を返す', async () => {
    const res = await request(app).get('/api/tag-categories');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('各カテゴリーに tagCount が含まれる', async () => {
    await db.tagCategory.create({ data: { name: `${TEST_PREFIX}カテゴリA` } });
    const res = await request(app).get('/api/tag-categories');
    expect(res.status).toBe(200);
    const found = res.body.find((c: { name: string }) => c.name === `${TEST_PREFIX}カテゴリA`);
    expect(found).toBeDefined();
    expect(typeof found.tagCount).toBe('number');
  });

  it('tagCount はカテゴリーに紐づくタグ数を返す', async () => {
    const cat = await db.tagCategory.create({ data: { name: `${TEST_PREFIX}カテゴリB` } });
    await db.tag.createMany({
      data: [
        { title: `${TEST_PREFIX}タグ1`, categoryId: cat.id },
        { title: `${TEST_PREFIX}タグ2`, categoryId: cat.id }
      ]
    });
    const res = await request(app).get('/api/tag-categories');
    const found = res.body.find((c: { id: number }) => c.id === cat.id);
    expect(found.tagCount).toBe(2);
  });
});

describe('POST /api/tag-categories', () => {
  it('name を指定してカテゴリーを作成できる', async () => {
    const res = await request(app)
      .post('/api/tag-categories')
      .send({ name: `${TEST_PREFIX}新カテゴリ` });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe(`${TEST_PREFIX}新カテゴリ`);
    expect(typeof res.body.id).toBe('number');
  });

  it('name が未指定のとき 400 を返す', async () => {
    const res = await request(app).post('/api/tag-categories').send({});
    expect(res.status).toBe(400);
  });

  it('同名のカテゴリーが既に存在する場合 409 を返す', async () => {
    await db.tagCategory.create({ data: { name: `${TEST_PREFIX}重複カテゴリ` } });
    const res = await request(app)
      .post('/api/tag-categories')
      .send({ name: `${TEST_PREFIX}重複カテゴリ` });
    expect(res.status).toBe(409);
  });
});

describe('PUT /api/tag-categories/:id', () => {
  it('カテゴリー名を更新できる', async () => {
    const cat = await db.tagCategory.create({ data: { name: `${TEST_PREFIX}旧名` } });
    const res = await request(app)
      .put(`/api/tag-categories/${cat.id}`)
      .send({ name: `${TEST_PREFIX}新名` });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe(`${TEST_PREFIX}新名`);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/tag-categories/99999')
      .send({ name: `${TEST_PREFIX}x` });
    expect(res.status).toBe(404);
  });

  it('name が空文字のとき 400 を返す', async () => {
    const cat = await db.tagCategory.create({ data: { name: `${TEST_PREFIX}名前あり` } });
    const res = await request(app).put(`/api/tag-categories/${cat.id}`).send({ name: '  ' });
    expect(res.status).toBe(400);
  });
});

describe('分ける印（autoSplit）', () => {
  const listed = async (id: number) => {
    const { body } = await request(app).get('/api/tag-categories');
    return (body as { id: number; autoSplit: boolean }[]).find((c) => c.id === id)?.autoSplit;
  };

  it('付けて作ると、一覧でも付いている。指定が無ければ付かない', async () => {
    const on = await request(app)
      .post('/api/tag-categories')
      .send({ name: `${TEST_PREFIX}衣装`, autoSplit: true });
    const off = await request(app)
      .post('/api/tag-categories')
      .send({ name: `${TEST_PREFIX}属性` });
    expect([on.body.autoSplit, off.body.autoSplit]).toEqual([true, false]);
    expect([await listed(on.body.id), await listed(off.body.id)]).toEqual([true, false]);
  });

  it('更新で付け外しでき、送らなければ今のまま', async () => {
    const name = `${TEST_PREFIX}衣装`;
    const { id } = await db.tagCategory.create({ data: { name } });
    const put = (body: object) => request(app).put(`/api/tag-categories/${id}`).send(body);
    await put({ name, autoSplit: true }).expect(200);
    expect(await listed(id)).toBe(true);
    await put({ name: `${name}2` }).expect(200);
    expect(await listed(id)).toBe(true);
    await put({ name, autoSplit: false }).expect(200);
    expect(await listed(id)).toBe(false);
  });

  it('真偽値でなければ 400 で断る', async () => {
    const res = await request(app)
      .post('/api/tag-categories')
      .send({ name: `${TEST_PREFIX}衣装`, autoSplit: 'true' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/tag-categories/:id', () => {
  it('タグが紐づいていないカテゴリーを削除できる', async () => {
    const cat = await db.tagCategory.create({ data: { name: `${TEST_PREFIX}削除対象` } });
    const res = await request(app).delete(`/api/tag-categories/${cat.id}`);
    expect(res.status).toBe(200);
    const found = await db.tagCategory.findUnique({ where: { id: cat.id } });
    expect(found).toBeNull();
  });

  it('タグが紐づいている場合 409 を返す', async () => {
    const cat = await db.tagCategory.create({ data: { name: `${TEST_PREFIX}使用中カテゴリ` } });
    await db.tag.create({ data: { title: `${TEST_PREFIX}紐づきタグ`, categoryId: cat.id } });
    const res = await request(app).delete(`/api/tag-categories/${cat.id}`);
    expect(res.status).toBe(409);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/tag-categories/99999');
    expect(res.status).toBe(404);
  });
});
