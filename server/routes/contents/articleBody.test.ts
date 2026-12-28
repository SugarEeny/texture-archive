// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createContentAccessGuard } from '../../middleware/accessScope';
import { createWriteGuard } from '../../helpers/writeGuard';
import { mountJsonParsers } from '../../helpers/jsonBodyParsers';
import { createContentsRouter } from '../contents';
import { createDocumentRouter } from '../document';
import { resetArticleLocksForTest } from '../../helpers/contentArticle/articleBodyFile';

// content を無条件 deleteMany するため専用 numbered DB を使う
const db = createTestDb('test237.db');

let dataDir: string;
let app: Express;

/** 本番と同じ順序（ボディ解析 → 認証 → 書き込みガード → 単品ガード → 合成ルータ） */
function buildApp(user: Parameters<typeof stubAuth>[0] = {}, withWriteGuard = true): Express {
  const a = express();
  mountJsonParsers(a);
  a.use(express.json());
  a.use(stubAuth(user));
  if (withWriteGuard) a.use('/api', createWriteGuard());
  a.use('/api/contents/:id', createContentAccessGuard(db));
  a.use('/api', createContentsRouter(db, dataDir));
  a.use('/api', createDocumentRouter(db, dataDir));
  a.use(errorHandler);
  return a;
}

async function clean() {
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  await db.content.deleteMany();
}

beforeEach(async () => {
  resetArticleLocksForTest();
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'article-body-'));
  for (const [id, name] of [
    ['article', '記事'],
    ['manga', '漫画']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  for (const [id, name] of [
    ['all', '全年齢'],
    ['r18', 'R18']
  ]) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  await clean();
  app = buildApp();
});

afterEach(async () => {
  await clean();
  await fs.rm(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

const makeManga = (data: { maturityRatingId?: string; url?: string } = {}) =>
  db.content.create({ data: { title: '親の漫画', contentTypeId: 'manga', ...data } });

/** 記事の本体（.md あり）を用意する */
async function makeArticle(body: string, parentContentId?: number) {
  const rel = `contents/other/a${Math.random().toString(36).slice(2)}`;
  const row = await db.content.create({
    data: { title: '記事', contentTypeId: 'article', path: rel, parentContentId }
  });
  await fs.mkdir(path.join(dataDir, rel), { recursive: true });
  await fs.writeFile(path.join(dataDir, rel, 'article.md'), body, 'utf8');
  await db.contentFile.create({
    data: { contentId: row.id, fileIndex: 0, fileName: 'article.md' }
  });
  return row;
}

const readBack = async (id: number) => {
  const res = await request(app)
    .get(`/api/contents/${id}/document/file`)
    .buffer(true)
    .parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  return res.status === 200 ? (res.body as Buffer).toString('utf8') : null;
};

async function makeCollected(): Promise<number> {
  const platform = await db.platform.create({ data: { name: 'テストプラットフォーム' } });
  const c = await db.collectedMetadata.create({
    data: {
      platformId: platform.id,
      externalId: 'X1',
      url: 'https://example.com/x1',
      payload: '{}',
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
  return c.id;
}

describe('PUT /api/contents/:id/article', () => {
  it('本体の本文を保存し /document/file で読み戻せる', async () => {
    const main = await makeArticle('旧');
    const res = await request(app).put(`/api/contents/${main.id}/article`).send({ body: '# 新\n' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(await readBack(main.id)).toBe('# 新\n');
  });

  it('子の本文も保存でき、前後の空白を保つ', async () => {
    const parent = await makeManga();
    const child = await makeArticle('旧', parent.id);
    const res = await request(app)
      .put(`/api/contents/${child.id}/article`)
      .send({ body: '\n本文  \n' });
    expect(res.status).toBe(200);
    expect(await readBack(child.id)).toBe('\n本文  \n');
  });

  it('.md が無い記事でも作って保存できる', async () => {
    const empty = await db.content.create({ data: { title: '空', contentTypeId: 'article' } });
    const res = await request(app).put(`/api/contents/${empty.id}/article`).send({ body: '作成' });
    expect(res.status).toBe(200);
    expect(await readBack(empty.id)).toBe('作成');
  });

  it('空白のみの本文は 400', async () => {
    const main = await makeArticle('旧');
    const res = await request(app).put(`/api/contents/${main.id}/article`).send({ body: ' \n ' });
    expect(res.status).toBe(400);
    expect(await readBack(main.id)).toBe('旧');
  });

  it('記事でない作品は 404', async () => {
    const manga = await makeManga();
    const res = await request(app).put(`/api/contents/${manga.id}/article`).send({ body: 'x' });
    expect(res.status).toBe(404);
  });

  it('html の記事は 400', async () => {
    const row = await db.content.create({
      data: { title: 'h', contentTypeId: 'article', path: 'contents/other/h' }
    });
    await fs.mkdir(path.join(dataDir, 'contents/other/h'), { recursive: true });
    await db.contentFile.create({
      data: { contentId: row.id, fileIndex: 0, fileName: 'article.html' }
    });
    const res = await request(app).put(`/api/contents/${row.id}/article`).send({ body: 'x' });
    expect(res.status).toBe(400);
  });

  it('アップロード中は 409', async () => {
    const main = await makeArticle('旧');
    const staging = path.join(dataDir, '.staging', String(main.id));
    await fs.mkdir(staging, { recursive: true });
    await fs.writeFile(path.join(staging, 'x.bin'), 'x');
    const res = await request(app).put(`/api/contents/${main.id}/article`).send({ body: '新' });
    expect(res.status).toBe(409);
  });

  it('採録由来の記事は保存後に採録の参照がページへ書き換わる', async () => {
    const manga = await makeManga();
    const collectedId = await makeCollected();
    const child = await makeArticle('旧', manga.id);
    await db.content.update({ where: { id: child.id }, data: { articleCollectedId: collectedId } });
    await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 3,
        totalBytes: 10,
        collectedAt: new Date(),
        importedAt: new Date(),
        importedContentId: manga.id
      }
    });
    const res = await request(app)
      .put(`/api/contents/${child.id}/article`)
      .send({ body: '![](ta:images/2)' });
    expect(res.status).toBe(200);
    expect(await readBack(child.id)).toBe('![](ta:page/2)');
  });

  it('collectedId を付けると Content.articleCollectedId に覚え、保存後に採録の参照を書き換える', async () => {
    const collectedId = await makeCollected();
    const main = await makeArticle('旧');
    await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 3,
        totalBytes: 10,
        collectedAt: new Date(),
        importedAt: new Date(),
        importedContentId: main.id
      }
    });
    const res = await request(app)
      .put(`/api/contents/${main.id}/article`)
      .send({ body: '![](ta:images/2)', collectedId });
    expect(res.status).toBe(200);
    const row = await db.content.findUniqueOrThrow({ where: { id: main.id } });
    expect(row.articleCollectedId).toBe(collectedId);
    expect(await readBack(main.id)).toBe('![](ta:page/2)');
  });

  it('存在しない collectedId は 400 で、本文もオーナーも書かない', async () => {
    const main = await makeArticle('旧');
    const res = await request(app)
      .put(`/api/contents/${main.id}/article`)
      .send({ body: '新', collectedId: 99999 });
    expect(res.status).toBe(400);
    expect(await readBack(main.id)).toBe('旧');
    const row = await db.content.findUniqueOrThrow({ where: { id: main.id } });
    expect(row.articleCollectedId).toBeNull();
  });

  it('collectedId が正の整数でなければ 400', async () => {
    const main = await makeArticle('旧');
    for (const bad of [0, -1, 1.5, 'a']) {
      const res = await request(app)
        .put(`/api/contents/${main.id}/article`)
        .send({ body: '新', collectedId: bad });
      expect(res.status).toBe(400);
    }
  });

  it('role=user は 403', async () => {
    const main = await makeArticle('旧');
    await ensureTestUser(db, 'u-article', 'user');
    const userApp = buildApp({ id: 'u-article', role: 'user' });
    const res = await request(userApp).put(`/api/contents/${main.id}/article`).send({ body: '新' });
    expect(res.status).toBe(403);
  });

  it('視聴制限で見えない作品は 404', async () => {
    const main = await makeArticle('旧');
    await db.content.update({ where: { id: main.id }, data: { maturityRatingId: 'r18' } });
    await ensureTestUser(db, 'u-article', 'user');
    const restricted = buildApp(
      { id: 'u-article', role: 'user', allowedMaturityIds: ['all'], allowUnrated: false },
      // 制限ユーザーは writeGuard が先に 403 にするので、単品ガードだけを確かめるため外す
      false
    );
    const res = await request(restricted)
      .put(`/api/contents/${main.id}/article`)
      .send({ body: '新' });
    expect(res.status).toBe(404);
    expect(await readBack(main.id)).toBe('旧');
  });
});

describe('POST /api/contents/:id/variants', () => {
  it('子の記事を作り、親のレーティングを引き継ぎ URL・日付が入る', async () => {
    const parent = await makeManga({ maturityRatingId: 'r18' });
    const res = await request(app).post(`/api/contents/${parent.id}/variants`).send({
      contentTypeId: 'article',
      body: '本文',
      label: '後日談',
      url: 'https://example.com/post/1',
      releaseDate: '2026-11-03',
      releasedAt: '2026-11-03T12:00:00Z'
    });
    expect(res.status).toBe(201);
    const row = await db.content.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.parentContentId).toBe(parent.id);
    expect(row.contentTypeId).toBe('article');
    expect(row.maturityRatingId).toBe('r18');
    expect(row.label).toBe('後日談');
    expect(row.url).toBe('https://example.com/post/1');
    expect(row.releaseDate?.toISOString()).toBe('2026-11-03T00:00:00.000Z');
    expect(row.releasedAt?.toISOString()).toBe('2026-11-03T12:00:00.000Z');
    expect(await readBack(res.body.id)).toBe('本文');
  });

  it('親が子なら 400', async () => {
    const parent = await makeManga();
    const child = await makeArticle('c', parent.id);
    const res = await request(app)
      .post(`/api/contents/${child.id}/variants`)
      .send({ contentTypeId: 'article', body: 'x' });
    expect(res.status).toBe(400);
  });

  it('親が無ければ 404', async () => {
    const res = await request(app)
      .post('/api/contents/999999/variants')
      .send({ contentTypeId: 'article', body: 'x' });
    expect(res.status).toBe(404);
  });

  it('contentTypeId が article 以外は 400', async () => {
    const parent = await makeManga();
    const res = await request(app)
      .post(`/api/contents/${parent.id}/variants`)
      .send({ contentTypeId: 'manga', body: 'x' });
    expect(res.status).toBe(400);
    expect(await db.content.count({ where: { parentContentId: parent.id } })).toBe(0);
  });

  it('空白のみの本文・不正な日付は 400', async () => {
    const parent = await makeManga();
    const post = (b: object) =>
      request(app)
        .post(`/api/contents/${parent.id}/variants`)
        .send({ contentTypeId: 'article', ...b });
    expect((await post({ body: '  ' })).status).toBe(400);
    expect((await post({ body: 'x', releaseDate: '2026-13-40' })).status).toBe(400);
    const badUrl = await post({ body: 'x', url: 'ftp://x' });
    expect(badUrl.status).toBe(400);
    expect(JSON.stringify(badUrl.body)).toContain('url は http(s) の URL');
    expect(await db.content.count({ where: { parentContentId: parent.id } })).toBe(0);
  });

  it('無い collectedId は 400 で行が残らない', async () => {
    const parent = await makeManga();
    const res = await request(app)
      .post(`/api/contents/${parent.id}/variants`)
      .send({ contentTypeId: 'article', body: 'x', collectedId: 999999 });
    expect(res.status).toBe(400);
    expect(await db.content.count({ where: { parentContentId: parent.id } })).toBe(0);
  });

  it('採録の参照が取り込み済みの束のページへ書き換わる', async () => {
    const parent = await makeManga();
    const collectedId = await makeCollected();
    await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 3,
        totalBytes: 10,
        collectedAt: new Date(),
        importedAt: new Date(),
        importedContentId: parent.id
      }
    });
    const res = await request(app)
      .post(`/api/contents/${parent.id}/variants`)
      .send({ contentTypeId: 'article', body: '![](ta:images/1)', collectedId });
    expect(res.status).toBe(201);
    expect(await readBack(res.body.id)).toBe('![](ta:page/1)');
  });

  it('親がアップロード中は 409', async () => {
    const parent = await makeManga();
    const staging = path.join(dataDir, '.staging', String(parent.id));
    await fs.mkdir(staging, { recursive: true });
    await fs.writeFile(path.join(staging, 'x.bin'), 'x');
    const res = await request(app)
      .post(`/api/contents/${parent.id}/variants`)
      .send({ contentTypeId: 'article', body: 'x' });
    expect(res.status).toBe(409);
  });

  it('role=user は 403、視聴制限で見えない親は 404', async () => {
    const parent = await makeManga({ maturityRatingId: 'r18' });
    await ensureTestUser(db, 'u-article', 'user');
    const userRes = await request(buildApp({ id: 'u-article', role: 'user' }))
      .post(`/api/contents/${parent.id}/variants`)
      .send({ contentTypeId: 'article', body: 'x' });
    expect(userRes.status).toBe(403);
    await ensureTestUser(db, 'u-article', 'user');
    const restricted = buildApp(
      { id: 'u-article', role: 'user', allowedMaturityIds: ['all'], allowUnrated: false },
      // 制限ユーザーは writeGuard が先に 403 にするので、単品ガードだけを確かめるため外す
      false
    );
    const res = await request(restricted)
      .post(`/api/contents/${parent.id}/variants`)
      .send({ contentTypeId: 'article', body: 'x' });
    expect(res.status).toBe(404);
  });
});
