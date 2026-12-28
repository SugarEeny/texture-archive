// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { createPlaylistsRouter } from './playlists';

/**
 * プレイリスト API（メタ）。**専用 test121.db**（playlist を無条件 deleteMany するため。
 * 同型の playlistAccess.test.ts / playlists.items.test.ts とも DB を分ける —
 * 同型のテストほど並列実行で互いの行を消し合う）。
 */
const db = createTestDb('test121.db');

const OWNER = 'playlists-owner';
const OTHER = 'playlists-other';
const ADMIN = 'playlists-admin';

function buildApp(userId: string, role = 'user'): Express {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: userId, role }));
  app.use('/api', createPlaylistsRouter(db));
  return app;
}

let ownerApp: Express;
let otherApp: Express;
let adminApp: Express;

interface PlaylistDtoShape {
  id: number;
  name: string;
  icon: string;
  isShared: boolean;
  sortOrder: number;
  isOwner: boolean;
  ownerName: string;
  itemCount: number;
}

async function cleanup() {
  await db.playlist.deleteMany();
}

async function seedPlaylist(userId: string, name: string, isShared = false, sortOrder = 0) {
  return db.playlist.create({ data: { userId, name, isShared, sortOrder } });
}

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  await ensureTestUser(db, ADMIN, 'admin');
  ownerApp = buildApp(OWNER);
  otherApp = buildApp(OTHER);
  adminApp = buildApp(ADMIN, 'admin');
});

beforeEach(cleanup);
afterEach(cleanup);

describe('GET /api/playlists', () => {
  it('1件も無ければ空配列', async () => {
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('自分のプレイリストは共有していなくても出る', async () => {
    await seedPlaylist(OWNER, '通勤用');
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ name: '通勤用', isOwner: true, itemCount: 0 });
  });

  it('sortOrder の昇順で返す', async () => {
    await seedPlaylist(OWNER, 'B', false, 1);
    await seedPlaylist(OWNER, 'A', false, 0);
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.body.map((p: PlaylistDtoShape) => p.name)).toEqual(['A', 'B']);
  });

  // 共有された他人のものは一覧に混ざるので、編集 UI の出し分けに isOwner と ownerName が要る
  it('他人の共有プレイリストは isOwner=false と ownerName つきで出る', async () => {
    await seedPlaylist(OTHER, '他人の共有', true);
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      name: '他人の共有',
      isOwner: false,
      ownerName: `fixture-${OTHER}`
    });
  });

  it('他人の非共有プレイリストは出ない', async () => {
    await seedPlaylist(OTHER, '他人の非共有', false);
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.body).toEqual([]);
  });

  // 自分の分が先、他人の共有分が後。どちらもそれぞれ sortOrder 順
  it('自分の分を先に、他人の共有分を後ろに並べる', async () => {
    await seedPlaylist(OTHER, '他人', true, 0);
    await seedPlaylist(OWNER, '自分', false, 5);
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.body.map((p: PlaylistDtoShape) => p.name)).toEqual(['自分', '他人']);
  });
});

describe('POST /api/playlists', () => {
  it('作成して 201 と DTO を返す', async () => {
    const res = await request(ownerApp).post('/api/playlists').send({ name: '作業用' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: '作業用',
      isShared: false,
      isOwner: true,
      itemCount: 0,
      sortOrder: 0
    });
  });

  it('icon の既定は headphones', async () => {
    const res = await request(ownerApp).post('/api/playlists').send({ name: 'a' });
    expect(res.body.icon).toBe('headphones');
  });

  it('icon を指定できる（値域は狭めない）', async () => {
    const res = await request(ownerApp).post('/api/playlists').send({ name: 'a', icon: 'video' });
    expect(res.body.icon).toBe('video');
  });

  it('sortOrder は自分の最大値 + 1（末尾に足す）', async () => {
    await seedPlaylist(OWNER, '既存', false, 7);
    const res = await request(ownerApp).post('/api/playlists').send({ name: '新規' });
    expect(res.body.sortOrder).toBe(8);
  });

  // 他人の sortOrder に引きずられない（採番は userId で絞る）
  it('他人の sortOrder は採番に影響しない', async () => {
    await seedPlaylist(OTHER, '他人', true, 99);
    const res = await request(ownerApp).post('/api/playlists').send({ name: '自分' });
    expect(res.body.sortOrder).toBe(0);
  });

  it.each([
    ['name 空', { name: '' }],
    ['name なし', {}],
    ['name 超過', { name: 'あ'.repeat(51) }],
    ['未知キー', { name: 'a', extra: 1 }],
    ['作成時の isShared', { name: 'a', isShared: true }]
  ])('%s は 400', async (_label, body) => {
    const res = await request(ownerApp).post('/api/playlists').send(body);
    expect(res.status).toBe(400);
  });

  it('別ユーザーが作ったものは相手の一覧に出ない（非共有）', async () => {
    await request(otherApp).post('/api/playlists').send({ name: '他人の' });
    const res = await request(ownerApp).get('/api/playlists');
    expect(res.body).toEqual([]);
  });
});

describe('PATCH /api/playlists/:id', () => {
  it('自分のプレイリストはリネームできる', async () => {
    const row = await seedPlaylist(OWNER, '旧');
    const res = await request(ownerApp).patch(`/api/playlists/${row.id}`).send({ name: '新' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('新');
  });

  it('共有トグルができる', async () => {
    const row = await seedPlaylist(OWNER, 'a');
    const res = await request(ownerApp).patch(`/api/playlists/${row.id}`).send({ isShared: true });
    expect(res.body.isShared).toBe(true);
  });

  it('他人の共有プレイリストは 403（存在は公開されているので伏せない）', async () => {
    const row = await seedPlaylist(OTHER, 'a', true);
    const res = await request(ownerApp).patch(`/api/playlists/${row.id}`).send({ name: 'x' });
    expect(res.status).toBe(403);
  });

  it('他人の非共有プレイリストは 404（存在を伏せる）', async () => {
    const row = await seedPlaylist(OTHER, 'a', false);
    const res = await request(ownerApp).patch(`/api/playlists/${row.id}`).send({ name: 'x' });
    expect(res.status).toBe(404);
  });

  /**
   * 設計の核心。ContentList は「admin は他ユーザーの通常リストを編集できる」が、
   * プレイリストは通さない。contentLists.test.ts 側のケースを写すと破れた状態が green になる。
   */
  it('admin であっても他人のプレイリストは編集できない', async () => {
    const shared = await seedPlaylist(OWNER, 'a', true);
    const priv = await seedPlaylist(OWNER, 'b', false);
    expect(
      (await request(adminApp).patch(`/api/playlists/${shared.id}`).send({ name: 'x' })).status
    ).toBe(403);
    expect(
      (await request(adminApp).patch(`/api/playlists/${priv.id}`).send({ name: 'x' })).status
    ).toBe(404);
  });

  it('未知キーは 400', async () => {
    const row = await seedPlaylist(OWNER, 'a');
    const res = await request(ownerApp).patch(`/api/playlists/${row.id}`).send({ nope: 1 });
    expect(res.status).toBe(400);
  });

  it('数値でない id は 400', async () => {
    const res = await request(ownerApp).patch('/api/playlists/abc').send({ name: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/playlists/:id', () => {
  it('自分のプレイリストは削除できる', async () => {
    const row = await seedPlaylist(OWNER, 'a');
    expect((await request(ownerApp).delete(`/api/playlists/${row.id}`)).status).toBe(200);
    expect(await db.playlist.count({ where: { id: row.id } })).toBe(0);
  });

  it('他人のものは削除できない（共有は 403 / 非共有は 404）', async () => {
    const shared = await seedPlaylist(OTHER, 'a', true);
    const priv = await seedPlaylist(OTHER, 'b', false);
    expect((await request(ownerApp).delete(`/api/playlists/${shared.id}`)).status).toBe(403);
    expect((await request(ownerApp).delete(`/api/playlists/${priv.id}`)).status).toBe(404);
  });

  it('admin であっても他人のプレイリストは削除できない', async () => {
    const row = await seedPlaylist(OWNER, 'a', true);
    expect((await request(adminApp).delete(`/api/playlists/${row.id}`)).status).toBe(403);
    expect(await db.playlist.count({ where: { id: row.id } })).toBe(1);
  });
});

describe('PUT /api/playlists/order', () => {
  it('配列の順に sortOrder を振り直す', async () => {
    const a = await seedPlaylist(OWNER, 'A', false, 0);
    const b = await seedPlaylist(OWNER, 'B', false, 1);
    const res = await request(ownerApp)
      .put('/api/playlists/order')
      .send({ ids: [b.id, a.id] });
    expect(res.status).toBe(200);
    const rows = await db.playlist.findMany({
      where: { userId: OWNER },
      orderBy: { sortOrder: 'asc' }
    });
    expect(rows.map((r) => r.name)).toEqual(['B', 'A']);
  });

  /**
   * 他人の id が混ざるのは複数タブ・古い画面からの送信で普通に起きるので、全体を失敗させない。
   * **採番は他人の id を除いたあとに 0 から振り直す**（送信配列の添字ではない）ので、
   * 自分の分だけが 0..n-1 の歯抜けなしになる。
   */
  it('他人の id が混ざっても 403 にせず自分の分だけ詰めて反映する', async () => {
    const mine = await seedPlaylist(OWNER, 'mine', false, 5);
    const theirs = await seedPlaylist(OTHER, 'theirs', true, 9);
    const res = await request(ownerApp)
      .put('/api/playlists/order')
      .send({ ids: [theirs.id, mine.id] });
    expect(res.status).toBe(200);
    expect((await db.playlist.findUnique({ where: { id: mine.id } }))!.sortOrder).toBe(0);
    // 他人の分は触らない
    expect((await db.playlist.findUnique({ where: { id: theirs.id } }))!.sortOrder).toBe(9);
  });

  it('ids が配列でなければ 400', async () => {
    expect((await request(ownerApp).put('/api/playlists/order').send({ ids: 'a' })).status).toBe(
      400
    );
  });

  /**
   * `/playlists/order` を `/playlists/:id` より後に登録すると :id==='order' として
   * 解釈され、並べ替えが 404 になる（dashboards が踏んだ罠の回帰）。
   */
  it('order は :id ルートに食われない', async () => {
    const res = await request(ownerApp).put('/api/playlists/order').send({ ids: [] });
    expect(res.status).toBe(200);
  });
});
