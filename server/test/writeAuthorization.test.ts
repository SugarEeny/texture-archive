// @vitest-environment node
/**
 * 書き込み認可（方式A: role='user' は閲覧専用）の退行検知。
 *
 * writeGuard.test.ts が middleware 単体を検証するのに対し、こちらは index.ts と
 * 同じ middleware スタックに実ルータを載せ、**実際のログインセッション経由**で
 * user ロールが書き込めないことを確認する。
 * フロントで導線を隠すだけでは防げない（全 API は fetch で直接叩ける）ため、
 * サーバー側で 403 になることをここで固定する。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createAuthRouter } from '../routes/auth';
import { createContentsRouter } from '../routes/contents';
import { createPlatformsRouter } from '../routes/platforms';
import { createTagsRouter } from '../routes/tags';
import { createSeriesRouter } from '../routes/series';
import { createFavoritesRouter } from '../routes/favorites';
import { createContentListsRouter } from '../routes/contentLists';
import { createPlaylistsRouter } from '../routes/playlists';
import { createBookmarkListsRouter } from '../routes/bookmarkLists';
import { createBookmarkListItemsRouter } from '../routes/bookmarkListItems';
import { createInboxRouter } from '../routes/inbox';
import { createRequireAuth, createOriginCheck, hashPassword } from '../helpers/auth';
import { createWriteGuard } from '../helpers/writeGuard';
import { createApiKeyAuth, resetApiKeyCacheForTest } from '../middleware/apiKeyAuth';
import { createApiScopeGuard } from '../middleware/apiScopeGuard';
import { generateApiKeyToken } from '../helpers/apiKeyToken';
import { serializeScopes, type ApiScope } from '../helpers/apiScopes';
import { errorHandler } from '../middleware/errorHandler';

// user / session を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test38.db');
const db = createDb(`file:${testDbPath}`);
const dataDir = path.resolve(__dirname, '../../data');

// index.ts の middleware スタックを再現（順序が本質: requireAuth → originCheck → writeGuard）
const app = express();
app.use(cookieParser());
app.use(express.json());
const originCheck = createOriginCheck();
app.use(
  '/api/auth',
  originCheck,
  createAuthRouter(db, (_req, _res, next) => next())
);
app.use('/api', createApiKeyAuth(db));
app.use('/api', createRequireAuth(db), originCheck);
app.use('/api', createApiScopeGuard());
app.use('/api', createWriteGuard());
app.use('/api', createContentsRouter(db, dataDir));
app.use('/api', createPlatformsRouter(db, dataDir));
app.use('/api', createTagsRouter(db, dataDir));
app.use('/api', createSeriesRouter(db));
app.use('/api', createFavoritesRouter(db));
app.use('/api', createContentListsRouter(db));
app.use('/api', createPlaylistsRouter(db));
app.use('/api', createBookmarkListsRouter(db));
app.use('/api', createBookmarkListItemsRouter(db));
app.use('/api', createInboxRouter(db, dataDir));
app.use(errorHandler);

const PASSWORD = 'write_guard_pass';

const login = async (username: string) => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password: PASSWORD });
  expect(res.status).toBe(200);
  return agent;
};

beforeAll(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
  const hash = await hashPassword(PASSWORD);
  await db.user.create({ data: { username: 'wg_admin', passwordHash: hash, role: 'admin' } });
  await db.user.create({ data: { username: 'wg_user', passwordHash: hash, role: 'user' } });
});

afterAll(async () => {
  await db.session.deleteMany();
  await db.user.deleteMany();
});

/** 指定ユーザーの API キーを発行して生トークンを返す */
async function issueKey(username: string, scopes: ApiScope[]): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { username } });
  const { token, tokenHash, prefix } = generateApiKeyToken();
  await db.apiKey.create({
    data: {
      userId: user.id,
      name: `${username} key`,
      tokenHash,
      prefix,
      scopes: serializeScopes(scopes)
    }
  });
  resetApiKeyCacheForTest();
  return token;
}

/**
 * 実効権限 = 「持ち主の role で許されること」∩「キーのスコープ」。
 * どちらか一方だけを緩めても権限が広がらないことを両方向から固定する
 * （交差が崩れると、キーを配った時点で持ち主以上の権限が漏れる）。
 */
describe('API キーの実効権限は role とスコープの交差', () => {
  it('contents:write を持つキーでも持ち主が user なら 403', async () => {
    // スコープ側は通るが writeGuard（role 側）で止まる
    const token = await issueKey('wg_user', ['contents:write']);
    const res = await request(app)
      .post('/api/contents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'x' });
    expect(res.status).toBe(403);
  });

  it('持ち主が admin でもスコープが無ければ 403', async () => {
    // role 側は通るが apiScopeGuard（スコープ側）で止まる
    const token = await issueKey('wg_admin', ['contents:read']);
    const res = await request(app)
      .post('/api/contents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('contents:write');
  });

  it('role とスコープの両方が揃えば通る', async () => {
    // 400（バリデーション）まで到達すれば認可は抜けている
    const token = await issueKey('wg_admin', ['contents:write']);
    const res = await request(app)
      .post('/api/contents')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('読み取りもスコープが無ければ 403', async () => {
    const token = await issueKey('wg_admin', ['stats:read']);
    expect(
      (await request(app).get('/api/contents').set('Authorization', `Bearer ${token}`)).status
    ).toBe(403);
  });
});

describe('user ロールの書き込みは 403', () => {
  it.each([
    ['post', '/api/contents'],
    ['put', '/api/contents/1'],
    ['delete', '/api/contents/1'],
    ['delete', '/api/contents/1/permanent'],
    // ボディで id 集合を受けるため、パスベースの単品ガードでは塞げない経路
    ['post', '/api/contents/batch-delete'],
    ['post', '/api/contents/batch-restore'],
    ['post', '/api/contents/batch-permanent'],
    ['put', '/api/contents/1/restore'],
    ['put', '/api/contents/1/page-annotations'],
    // 記事は注釈と同じライブラリ共有のメタデータなので、USER_WRITABLE に足さず admin 限定にしている
    ['put', '/api/contents/1/article'],
    ['post', '/api/contents/1/variants'],
    ['post', '/api/platforms'],
    ['put', '/api/platforms/1'],
    ['delete', '/api/platforms/1'],
    ['post', '/api/tags'],
    ['delete', '/api/tags/1'],
    ['post', '/api/series'],
    // マスタ CSV。取り込みは全マスタを書き換える口なので user には開かない
    ['post', '/api/master-csv/tags/preview'],
    ['post', '/api/master-csv/tags/import'],
    // お気に入りは PUT / DELETE のみ許可。POST は個人状態の口として存在しない
    ['post', '/api/favorites/creators/1']
  ])('%s %s', async (method, url) => {
    const agent = await login('wg_user');
    const call = (agent as unknown as Record<string, (u: string) => request.Test>)[method];
    const res = await call.call(agent, url).send({ ids: [1] });
    expect(res.status).toBe(403);
  });

  it('読み取りは許可される', async () => {
    const agent = await login('wg_user');
    const res = await agent.get('/api/platforms');
    expect(res.status).toBe(200);
  });
});

describe('user ロールでも書ける個人状態', () => {
  // アローリスト（USER_WRITABLE）の許可側の退行検知。403 になったら user がお気に入りを
  // 付けられなくなるので、拒否側と同じ重さで固定しておく
  it('PUT / DELETE /api/favorites/creators/:id が 403 にならない', async () => {
    const agent = await login('wg_user');
    const creator = await db.creator.create({ data: { name: '__wg_favorite__' } });
    try {
      const put = await agent.put(`/api/favorites/creators/${creator.id}`);
      expect(put.status).toBe(200);
      const del = await agent.delete(`/api/favorites/creators/${creator.id}`);
      expect(del.status).toBe(200);
    } finally {
      await db.creator.delete({ where: { id: creator.id } });
    }
  });

  // マイリストは user が自分で作って回すものなので、作成〜削除まで一連が通ることを固定する
  it('マイリストの作成・更新・削除が 403 にならない', async () => {
    const agent = await login('wg_user');

    const created = await agent.post('/api/content-lists').send({ name: '__wg_list__' });
    expect(created.status).toBe(201);

    const patched = await agent
      .patch(`/api/content-lists/${created.body.id}`)
      .send({ name: '__wg_list_renamed__' });
    expect(patched.status).toBe(200);

    const deleted = await agent.delete(`/api/content-lists/${created.body.id}`);
    expect(deleted.status).toBe(200);
  });

  /**
   * プレイリストも user が自分で作って回すもの。ルートを足したのに writeGuard の
   * USER_WRITABLE への登録を忘れると、stubAuth を使うルートテストは writeGuard を
   * 通らないので green のまま、実セッションの user だけ 403 になる。
   */
  it('プレイリストの作成・更新・項目操作・削除が 403 にならない', async () => {
    const agent = await login('wg_user');

    const created = await agent.post('/api/playlists').send({ name: '__wg_playlist__' });
    expect(created.status).toBe(201);
    const id = created.body.id;

    expect((await agent.patch(`/api/playlists/${id}`).send({ name: '__wg_pl2__' })).status).toBe(
      200
    );
    expect((await agent.put('/api/playlists/order').send({ ids: [id] })).status).toBe(200);
    expect((await agent.put(`/api/playlists/${id}/items`).send({ items: [] })).status).toBe(200);
    expect((await agent.post(`/api/playlists/${id}/items`).send({ items: [] })).status).toBe(200);
    expect((await agent.put(`/api/playlists/${id}/items/reorder`).send({ ids: [] })).status).toBe(
      200
    );
    expect((await agent.delete(`/api/playlists/${id}/items/999999`)).status).toBe(200);
    expect((await agent.delete(`/api/playlists/${id}`)).status).toBe(200);
  });

  it('ブックマークリストの作成・更新・並べ替え・削除が 403 にならず、admin は他人のを触れない', async () => {
    const agent = await login('wg_user');
    const created = await agent.post('/api/bookmark-lists').send({ name: '__wg_bml__' });
    expect(created.status).toBe(201);
    const id = created.body.id;
    try {
      expect(
        (await agent.patch(`/api/bookmark-lists/${id}`).send({ name: '__wg_bml2__' })).status
      ).toBe(200);
      expect((await agent.put('/api/bookmark-lists/order').send({ ids: [id] })).status).toBe(200);
      // 403 でなければ通過（無いブックマークは 404 になる）
      expect((await agent.put(`/api/bookmark-lists/${id}/items/999999`).send({})).status).toBe(404);
      expect(
        (await agent.put(`/api/bookmark-lists/${id}/reorder`).send({ bookmarkIds: [] })).status
      ).toBe(200);
      expect((await agent.delete(`/api/bookmark-lists/${id}/items/999999`)).status).toBe(200);
      const adminAgent = await login('wg_admin');
      expect((await adminAgent.patch(`/api/bookmark-lists/${id}`).send({ name: 'x' })).status).toBe(
        404
      );
      expect((await adminAgent.delete(`/api/bookmark-lists/${id}`)).status).toBe(404);
    } finally {
      expect((await agent.delete(`/api/bookmark-lists/${id}`)).status).toBe(200);
    }
  });

  // 権限は role ではなく所有者で決まる。admin であっても他人のプレイリストは触れない
  it('admin でも他人のプレイリストは編集・削除できない', async () => {
    const userAgent = await login('wg_user');
    const created = await userAgent.post('/api/playlists').send({ name: '__wg_owned__' });
    const id = created.body.id;
    try {
      const adminAgent = await login('wg_admin');
      expect((await adminAgent.patch(`/api/playlists/${id}`).send({ name: 'x' })).status).toBe(404);
      expect((await adminAgent.delete(`/api/playlists/${id}`)).status).toBe(404);
    } finally {
      await userAgent.delete(`/api/playlists/${id}`);
    }
  });
});

describe('admin ロールは書き込みガードを通過する', () => {
  // 403 で弾かれないことだけを見る（バリデーション由来の 400 等は通過の証拠になる）
  it('POST /api/platforms が 403 にならない', async () => {
    const agent = await login('wg_admin');
    const res = await agent.post('/api/platforms').send({});
    expect(res.status).not.toBe(403);
  });

  it('POST /api/contents/batch-delete が 403 にならない', async () => {
    const agent = await login('wg_admin');
    const res = await agent.post('/api/contents/batch-delete').send({ ids: [] });
    expect(res.status).not.toBe(403);
  });
});

/**
 * 採録（ブラウザ拡張の投函）は user ロールに一切開かない。
 *
 * 投函・閲覧・実体化のすべてが admin の作業。投函だけを開くと、閲覧も実体化もできない
 * 相手が書き込みだけできる状態になり、しかも件数・容量の上限がどこにも無い。
 *
 * `/inbox/` 配下の**存在しないパス**でも 403 になることを確かめる — writeGuard は
 * ルートの有無を見ないので、緩んでいれば 404（＝ガードを抜けてルータへ落ちた）、
 * 締まっていれば 403 になる。この差がアローリストの効き具合の検出になる。
 */
describe('採録は user ロールに開かない', () => {
  const INBOX_PLATFORM = '__wg_inbox_platform__';
  let inboxPlatformId = 0;

  const envelope = (externalId: string) => ({
    platform: INBOX_PLATFORM,
    externalId,
    url: `https://example.com/work/${externalId}`,
    moduleVersion: 1,
    collectedAt: '2026-08-23T01:02:03.000Z',
    missing: [],
    payload: { title: '採録した作品' }
  });

  beforeAll(async () => {
    // db push 直後の DB はマスタが空。未登録の platform 名は仮登録になるが、
    // 他テストの共有 DB を汚さないよう、403 でないことを 201 で示すためのマスタ行を用意する
    inboxPlatformId = (
      await db.platform.upsert({
        where: { name: INBOX_PLATFORM },
        create: { name: INBOX_PLATFORM },
        update: {}
      })
    ).id;
  });

  afterAll(async () => {
    await db.collectedMetadata.deleteMany({ where: { platformId: inboxPlatformId } });
    await db.platform.delete({ where: { id: inboxPlatformId } });
  });

  it('POST /api/inbox/collected は role=user では 403', async () => {
    const agent = await login('wg_user');
    const res = await agent.post('/api/inbox/collected').send(envelope('WG-USER-1'));
    expect(res.status).toBe(403);
  });

  it('POST /api/inbox/collected が admin でも通る', async () => {
    const agent = await login('wg_admin');
    const res = await agent.post('/api/inbox/collected').send(envelope('WG-ADMIN-1'));
    expect(res.status).toBe(201);
  });

  it.each([
    ['delete', '/api/inbox/collected'],
    ['post', '/api/inbox/collected/1/materialize'],
    ['put', '/api/inbox/collected']
  ])('%s %s は role=user では 403（404 ではない）', async (method, url) => {
    const agent = await login('wg_user');
    const call = (agent as unknown as Record<string, (u: string) => request.Test>)[method];
    const res = await call.call(agent, url).send({});
    // 404 が返ったらガードが前方一致で緩んでいる（存在しないルータまで到達している）
    expect(res.status).toBe(403);
  });
});
