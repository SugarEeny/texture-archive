// @vitest-environment node
/**
 * 照会の結果に出す作品の絵の配信口（`GET /inbox/owned-elsewhere/contents/:id/thumbnail`）の結合テスト。
 * 拡張のキー（inbox:read）で作品一覧と同じ絵が読めること・media:read は要らないこと・
 * 照会と同じ範囲（ゴミ箱の作品は出さない）を固定する。
 * content / platform を deleteMany するため専用 numbered DB（test251）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import type { ApiScope } from '../helpers/apiScopes';
import { buildContentPath, buildMetaDir } from '../helpers/storage';

const db = createTestDb('test251.db');
// 実 data/ を指すとユーザーの実データを触るため隔離する
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-owned-thumb-'));

function buildApp(scopes?: ApiScope[]) {
  const app = express();
  app.use(stubAuth({ role: 'admin' }));
  if (scopes) {
    app.use('/api', (req, _res, next) => {
      req.apiKey = { id: 'k1', scopes, via: 'header' };
      next();
    });
    app.use('/api', createApiScopeGuard());
  }
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}
const app = buildApp();
const urlOf = (id: number | string) => `/api/inbox/owned-elsewhere/contents/${id}/thumbnail`;

/** 作品を作り、サムネイルの実ファイルを作品の .meta に置く（作品一覧の絵と同じ置き場所） */
async function contentWithThumbnail(bytes: Buffer, over: { deletedAt?: Date } = {}) {
  const c = await db.content.create({
    data: {
      title: '魔女の旅',
      contentTypeId: 'ct',
      thumbnailPath: 'thumbnail.webp',
      ...over
    }
  });
  const metaDir = buildMetaDir(await buildContentPath(c.id, dataDir, db));
  fs.mkdirSync(metaDir, { recursive: true });
  fs.writeFileSync(path.join(metaDir, 'thumbnail.webp'), bytes);
  return c.id;
}

const BYTES = Buffer.from('RIFF0000WEBPVP8 fake-thumbnail');

beforeEach(async () => {
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'ct' },
    update: {},
    create: { id: 'ct', name: 'ct' }
  });
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /inbox/owned-elsewhere/contents/:id/thumbnail', () => {
  it('作品の絵をそのまま返し、毎回確認させる（no-cache）', async () => {
    const id = await contentWithThumbnail(BYTES);
    const res = await request(app).get(urlOf(id)).buffer(true);
    expect(res.status).toBe(200);
    expect(Buffer.from(res.body as Buffer).equals(BYTES)).toBe(true);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('inbox:read だけのキーで読める（media:read は要らない）。inbox:write だけでは 403', async () => {
    const id = await contentWithThumbnail(BYTES);
    expect((await request(buildApp(['inbox:read'])).get(urlOf(id))).status).toBe(200);
    expect((await request(buildApp(['inbox:write'])).get(urlOf(id))).status).toBe(403);
  });

  it('ゴミ箱の作品は 404（照会と同じ範囲）', async () => {
    const id = await contentWithThumbnail(BYTES, { deletedAt: new Date() });
    expect((await request(app).get(urlOf(id))).status).toBe(404);
  });

  it('作品が無い・絵の実ファイルが無い・id が数でないは 404', async () => {
    const bare = await db.content.create({ data: { title: '絵なし', contentTypeId: 'ct' } });
    expect((await request(app).get(urlOf(bare.id))).status).toBe(404);
    expect((await request(app).get(urlOf(999999))).status).toBe(404);
    expect((await request(app).get(urlOf('abc'))).status).toBe(404);
  });
});
