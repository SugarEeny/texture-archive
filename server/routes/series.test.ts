// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../helpers/prismaClient';
import path from 'path';
import { createSeriesRouter } from './series';
import { stubAuth } from '../test/stubAuth';

// series を deleteMany するため専用 numbered DB を使う（共有 test.db だと並列衝突する）
const testDbPath = path.resolve(__dirname, '../../prisma/test79.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
// profile は requireScope(req) を呼ぶため認証コンテキストが要る
app.use(stubAuth());
app.use('/api', createSeriesRouter(db));

const TEST_PREFIX = '__series_test__';

beforeEach(async () => {
  await db.series.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
});

afterEach(async () => {
  await db.series.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
});

describe('GET /api/series', () => {
  it('0件のとき空配列を返す', async () => {
    const res = await request(app).get('/api/series');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('シリーズ一覧を title 昇順で返す', async () => {
    await db.series.createMany({
      data: [{ title: `${TEST_PREFIX}Z` }, { title: `${TEST_PREFIX}A` }]
    });
    const res = await request(app).get('/api/series');
    expect(res.status).toBe(200);
    const testItems = res.body.filter((s: { title: string }) => s.title.startsWith(TEST_PREFIX));
    expect(testItems[0].title).toBe(`${TEST_PREFIX}A`);
    expect(testItems[1].title).toBe(`${TEST_PREFIX}Z`);
  });

  it('各アイテムに usageCount フィールドが含まれる', async () => {
    await db.series.create({ data: { title: `${TEST_PREFIX}usage` } });
    const res = await request(app).get('/api/series');
    expect(res.status).toBe(200);
    const item = res.body.find((s: { title: string }) => s.title === `${TEST_PREFIX}usage`);
    expect(item).toBeDefined();
    expect(typeof item.usageCount).toBe('number');
  });
});

describe('POST /api/series', () => {
  it('title でシリーズを作成できる', async () => {
    const res = await request(app)
      .post('/api/series')
      .send({ title: `${TEST_PREFIX}new` });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe(`${TEST_PREFIX}new`);
    expect(res.body.id).toBeDefined();
  });

  it('title が未指定のとき 400 を返す', async () => {
    const res = await request(app).post('/api/series').send({});
    expect(res.status).toBe(400);
  });

  it('同名のシリーズは 409 を返す', async () => {
    await db.series.create({ data: { title: `${TEST_PREFIX}dup` } });
    const res = await request(app)
      .post('/api/series')
      .send({ title: `${TEST_PREFIX}dup` });
    expect(res.status).toBe(409);
  });

  it('NFD の title は NFC に正規化して保存される', async () => {
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app).post('/api/series').send({ title: nfd });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe(nfc);
  });
});

describe('PUT /api/series/:id', () => {
  it('title を更新できる', async () => {
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}before` } });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ title: `${TEST_PREFIX}after` });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe(`${TEST_PREFIX}after`);
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/series/99999')
      .send({ title: `${TEST_PREFIX}x` });
    expect(res.status).toBe(404);
  });

  it('NFD の title は NFC に正規化して保存される', async () => {
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}rename_before` } });
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app).put(`/api/series/${s.id}`).send({ title: nfd });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe(nfc);
  });
});

describe('シリーズの別名', () => {
  it('GET 一覧: 別名を持つシリーズは aliases（name 昇順）を含む', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}alias_list`,
        aliases: { create: [{ name: `${TEST_PREFIX}z` }, { name: `${TEST_PREFIX}a` }] }
      }
    });
    const res = await request(app).get('/api/series');
    const item = res.body.find((x: { id: number }) => x.id === s.id);
    expect(item.aliases).toEqual([`${TEST_PREFIX}a`, `${TEST_PREFIX}z`]);
  });

  it('GET 一覧: 別名 0 件なら aliases: [] が必ず載る', async () => {
    await db.series.create({ data: { title: `${TEST_PREFIX}alias_none` } });
    const res = await request(app).get('/api/series');
    const item = res.body.find((x: { title: string }) => x.title === `${TEST_PREFIX}alias_none`);
    expect(item.aliases).toEqual([]);
  });

  it('GET profile: aliases を含む', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}alias_profile`,
        aliases: { create: [{ name: `${TEST_PREFIX}profile_alias` }] }
      }
    });
    const res = await request(app).get(`/api/series/${s.id}/profile`);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}profile_alias`]);
  });

  it('POST: aliases を指定して作成できる（name 昇順で返る）', async () => {
    const res = await request(app)
      .post('/api/series')
      .send({ title: `${TEST_PREFIX}alias_post`, aliases: [`${TEST_PREFIX}z`, `${TEST_PREFIX}a`] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}a`, `${TEST_PREFIX}z`]);
  });

  it('POST: aliases が未指定なら空配列になる', async () => {
    const res = await request(app)
      .post('/api/series')
      .send({ title: `${TEST_PREFIX}alias_post_none` });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([]);
  });

  it('POST: NFD の alias は NFC に正規化して保存される', async () => {
    const nfd = `${TEST_PREFIX}${'が'.normalize('NFD')}`;
    const nfc = `${TEST_PREFIX}${'が'.normalize('NFC')}`;
    expect(nfd).not.toBe(nfc);
    const res = await request(app)
      .post('/api/series')
      .send({ title: `${TEST_PREFIX}alias_nfd_post`, aliases: [nfd] });
    expect(res.status).toBe(201);
    expect(res.body.aliases).toEqual([nfc]);
  });

  it('POST: 自分の名前と同じ別名は 409 を返し、シリーズ自体も作られない', async () => {
    const title = `${TEST_PREFIX}alias_self_conflict`;
    const res = await request(app)
      .post('/api/series')
      .send({ title, aliases: [title] });
    expect(res.status).toBe(409);
    expect(await db.series.findFirst({ where: { title } })).toBeNull();
  });

  it('POST: 名前が既存の別名と重複するなら 409', async () => {
    await db.series.create({
      data: {
        title: `${TEST_PREFIX}post_name_vs_alias_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}post_name_vs_alias_target` }] }
      }
    });
    const res = await request(app)
      .post('/api/series')
      .send({ title: `${TEST_PREFIX}post_name_vs_alias_target` });
    expect(res.status).toBe(409);
  });

  it('POST: 別名が既存の本名と重複するなら 409', async () => {
    await db.series.create({ data: { title: `${TEST_PREFIX}post_alias_vs_name_target` } });
    const res = await request(app)
      .post('/api/series')
      .send({
        title: `${TEST_PREFIX}post_alias_vs_name_new`,
        aliases: [`${TEST_PREFIX}post_alias_vs_name_target`]
      });
    expect(res.status).toBe(409);
  });

  it('POST: 別名が既存の別名と重複するなら 409', async () => {
    await db.series.create({
      data: {
        title: `${TEST_PREFIX}post_alias_vs_alias_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}post_alias_vs_alias_target` }] }
      }
    });
    const res = await request(app)
      .post('/api/series')
      .send({
        title: `${TEST_PREFIX}post_alias_vs_alias_new`,
        aliases: [`${TEST_PREFIX}post_alias_vs_alias_target`]
      });
    expect(res.status).toBe(409);
  });

  it('PUT: aliases を指定すると全置換される', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}alias_put_replace`,
        aliases: { create: [{ name: `${TEST_PREFIX}old_alias` }] }
      }
    });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ aliases: [`${TEST_PREFIX}new_alias`] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}new_alias`]);
    const stored = await db.seriesAlias.findMany({ where: { seriesId: s.id } });
    expect(stored.map((a) => a.name)).toEqual([`${TEST_PREFIX}new_alias`]);
  });

  it('PUT: aliases 未指定なら既存の別名を維持する', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}alias_put_keep`,
        aliases: { create: [{ name: `${TEST_PREFIX}kept_alias` }] }
      }
    });
    const res = await request(app).put(`/api/series/${s.id}`).send({});
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}kept_alias`]);
  });

  it('PUT: 空配列を指定すると全別名が削除される', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}alias_put_clear`,
        aliases: { create: [{ name: `${TEST_PREFIX}to_clear` }] }
      }
    });
    const res = await request(app).put(`/api/series/${s.id}`).send({ aliases: [] });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([]);
  });

  it('PUT: 別名をそのまま送り直しても 409 にならない（自分自身の別名とは比較しない）', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}alias_put_idempotent`,
        aliases: { create: [{ name: `${TEST_PREFIX}idempotent_alias` }] }
      }
    });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ aliases: [`${TEST_PREFIX}idempotent_alias`] });
    expect(res.status).toBe(200);
  });

  it('PUT: 改名しつつ旧名を別名へ落とす更新が1リクエストで通る', async () => {
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}carry_before` } });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({
        title: `${TEST_PREFIX}carry_after`,
        aliases: [`${TEST_PREFIX}carry_before`]
      });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe(`${TEST_PREFIX}carry_after`);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}carry_before`]);
  });

  it('PUT: 自分の別名だった文字列へ改名できる（別名から名前への昇格）', async () => {
    const s = await db.series.create({
      data: {
        title: `${TEST_PREFIX}promote_before`,
        aliases: { create: [{ name: `${TEST_PREFIX}promote_target` }] }
      }
    });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ title: `${TEST_PREFIX}promote_target`, aliases: [] });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe(`${TEST_PREFIX}promote_target`);
    expect(res.body.aliases).toEqual([]);
  });

  it('PUT: title と aliases を同時に変えても、変更後の名前どうしなら通る', async () => {
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}both_before` } });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({
        title: `${TEST_PREFIX}both_after`,
        aliases: [`${TEST_PREFIX}both_before`]
      });
    expect(res.status).toBe(200);
    expect(res.body.aliases).toEqual([`${TEST_PREFIX}both_before`]);
  });

  it('PUT: 既存の別名と同じ名前へ改名すると 409（他者の別名との比較）', async () => {
    await db.series.create({
      data: {
        title: `${TEST_PREFIX}rename_conflict_owner`,
        aliases: { create: [{ name: `${TEST_PREFIX}rename_conflict_alias` }] }
      }
    });
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}rename_conflict_before` } });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ title: `${TEST_PREFIX}rename_conflict_alias` });
    expect(res.status).toBe(409);
  });

  it('PUT: 別名が既存の本名と重複するなら 409', async () => {
    await db.series.create({ data: { title: `${TEST_PREFIX}put_alias_vs_name_target` } });
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}put_alias_vs_name_owner` } });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ aliases: [`${TEST_PREFIX}put_alias_vs_name_target`] });
    expect(res.status).toBe(409);
  });

  it('PUT: 別名が既存の別名と重複するなら 409', async () => {
    await db.series.create({
      data: {
        title: `${TEST_PREFIX}put_alias_vs_alias_owner1`,
        aliases: { create: [{ name: `${TEST_PREFIX}put_alias_vs_alias_target` }] }
      }
    });
    const s = await db.series.create({
      data: { title: `${TEST_PREFIX}put_alias_vs_alias_owner2` }
    });
    const res = await request(app)
      .put(`/api/series/${s.id}`)
      .send({ aliases: [`${TEST_PREFIX}put_alias_vs_alias_target`] });
    expect(res.status).toBe(409);
  });

  it('PUT: 存在しない ID は 404 を返す', async () => {
    const res = await request(app)
      .put('/api/series/99999')
      .send({ aliases: [`${TEST_PREFIX}x`] });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/series/:id', () => {
  it('使用件数 0 のシリーズを削除できる', async () => {
    const s = await db.series.create({ data: { title: `${TEST_PREFIX}del` } });
    const res = await request(app).delete(`/api/series/${s.id}`);
    expect(res.status).toBe(200);
    const found = await db.series.findUnique({ where: { id: s.id } });
    expect(found).toBeNull();
  });

  it('存在しない ID は 404 を返す', async () => {
    const res = await request(app).delete('/api/series/99999');
    expect(res.status).toBe(404);
  });
});
