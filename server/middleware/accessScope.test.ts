// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import {
  createAccessScope,
  createContentAccessGuard,
  invalidateUserScope,
  invalidateContentRating,
  resetAccessScopeCacheForTest
} from './accessScope';
import { errorHandler } from './errorHandler';
import { stubAuth, ensureTestUser } from '../test/stubAuth';

// user / content を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test41.db');
const db = createDb(`file:${testDbPath}`);

const RESTRICTED_USER = 'scope-restricted';
const ADMIN_USER = 'scope-admin';

let allContentId: number;
let r18ContentId: number;
let unratedContentId: number;

const buildApp = (user: { id: string; role: string }) => {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: user.id, username: user.id, role: user.role }));
  app.use(createAccessScope(db));
  app.use('/api/contents/:id', createContentAccessGuard(db));
  app.use('/api/media/:id/thumbnail', createContentAccessGuard(db));
  // ガードを通過したことが分かるダミールート
  app.get('/api/contents/:id', (req, res) => res.json({ id: req.params.id }));
  app.get('/api/contents/:id/page/:n', (req, res) => res.json({ ok: true }));
  app.get('/api/contents/count', (_req, res) => res.json({ count: 1 }));
  app.get('/api/media/:id/thumbnail', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return app;
};

beforeEach(async () => {
  resetAccessScopeCacheForTest();
  await db.userMaturityAllow.deleteMany();
  await db.content.deleteMany();
  await db.user.deleteMany();

  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
  for (const [id, name] of [
    ['all', '全年齢'],
    ['r18', 'R18']
  ]) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
  }

  await ensureTestUser(db, RESTRICTED_USER, 'user');
  await ensureTestUser(db, ADMIN_USER, 'admin');
  // 制限ユーザーには「全年齢のみ」を許可する
  await db.userMaturityAllow.create({
    data: { userId: RESTRICTED_USER, maturityRatingId: 'all' }
  });

  const mk = async (maturityRatingId: string | null) =>
    (await db.content.create({ data: { title: 't', contentTypeId: 'manga', maturityRatingId } }))
      .id;
  allContentId = await mk('all');
  r18ContentId = await mk('r18');
  unratedContentId = await mk(null);
});

afterEach(async () => {
  resetAccessScopeCacheForTest();
  await db.userMaturityAllow.deleteMany();
  await db.content.deleteMany();
  await db.user.deleteMany();
});

describe('createContentAccessGuard', () => {
  it('許可レーティングの作品は通す', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/contents/${allContentId}`
    );
    expect(res.status).toBe(200);
  });

  // 403 だと「存在するが見せない」ことが分かってしまう
  it('許可外レーティングの作品は 404', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/contents/${r18ContentId}`
    );
    expect(res.status).toBe(404);
  });

  it('レーティング未設定の作品は既定（allowUnrated=false）で 404', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/contents/${unratedContentId}`
    );
    expect(res.status).toBe(404);
  });

  it('allowUnratedContent=true なら未設定の作品も見える', async () => {
    await db.user.update({
      where: { id: RESTRICTED_USER },
      data: { allowUnratedContent: true }
    });
    invalidateUserScope(RESTRICTED_USER);

    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/contents/${unratedContentId}`
    );
    expect(res.status).toBe(200);
  });

  // ページ画像・動画セグメントなど :id 配下の全経路が一括で塞がることの確認
  it('配下のネストしたパスも塞ぐ', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/contents/${r18ContentId}/page/1`
    );
    expect(res.status).toBe(404);
  });

  it('サムネイル配信も塞ぐ', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/media/${r18ContentId}/thumbnail`
    );
    expect(res.status).toBe(404);
  });

  it('admin は許可外レーティングも見える', async () => {
    const res = await request(buildApp({ id: ADMIN_USER, role: 'admin' })).get(
      `/api/contents/${r18ContentId}`
    );
    expect(res.status).toBe(200);
  });

  it('許可行が0件のユーザーは制限なし', async () => {
    await db.userMaturityAllow.deleteMany({ where: { userId: RESTRICTED_USER } });
    invalidateUserScope(RESTRICTED_USER);

    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      `/api/contents/${r18ContentId}`
    );
    expect(res.status).toBe(200);
  });

  // /contents/count や /contents/batch-delete のような非数値セグメントは
  // 単品ガードでは判定できない。where フラグメント側の責務
  it('id が数値でないパスは素通しする', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      '/api/contents/count'
    );
    expect(res.status).toBe(200);
  });

  it('存在しない作品はガードで止めず各ルートの 404 に委ねる', async () => {
    const res = await request(buildApp({ id: RESTRICTED_USER, role: 'user' })).get(
      '/api/contents/999999'
    );
    // ダミールートは 200 を返す = ガードは素通しした
    expect(res.status).toBe(200);
  });
});

describe('キャッシュの無効化', () => {
  it('作品のレーティング変更は invalidateContentRating で反映される', async () => {
    const app = request(buildApp({ id: RESTRICTED_USER, role: 'user' }));
    expect((await app.get(`/api/contents/${allContentId}`)).status).toBe(200);

    await db.content.update({
      where: { id: allContentId },
      data: { maturityRatingId: 'r18' }
    });
    // 無効化しないとキャッシュが古いまま
    invalidateContentRating(allContentId);

    expect((await app.get(`/api/contents/${allContentId}`)).status).toBe(404);
  });

  it('許可レーティングの変更は invalidateUserScope で反映される', async () => {
    const app = request(buildApp({ id: RESTRICTED_USER, role: 'user' }));
    expect((await app.get(`/api/contents/${r18ContentId}`)).status).toBe(404);

    await db.userMaturityAllow.create({
      data: { userId: RESTRICTED_USER, maturityRatingId: 'r18' }
    });
    invalidateUserScope(RESTRICTED_USER);

    expect((await app.get(`/api/contents/${r18ContentId}`)).status).toBe(200);
  });
});
