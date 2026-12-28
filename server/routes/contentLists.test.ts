// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createContentListsRouter } from './contentLists';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../test/stubAuth';

// content / contentList を deleteMany するため専用 numbered DB を使う
// （.claude/rules/testing.md）
const testDbPath = path.resolve(__dirname, '../../prisma/test49.db');
const db = createDb(`file:${testDbPath}`);

const OTHER_USER_ID = 'content-lists-other-user';
const ADMIN_USER_ID = 'content-lists-admin-user';
const TEST_PREFIX = '__content_lists_test__';

/** レスポンスの lists 要素。テストで名前・フラグを読むぶんだけ定義する */
interface ContentListDto {
  id: number;
  name: string;
  icon: string;
  isShared: boolean;
  isSystem: boolean;
  isOwner: boolean;
  itemCount: number;
}

let app!: express.Express;
let otherApp!: express.Express;
let adminApp!: express.Express;

function buildApp(userId: string, role = 'user'): express.Express {
  const a = express();
  a.use(express.json());
  a.use(stubAuth({ id: userId, role }));
  a.use('/api', createContentListsRouter(db));
  return a;
}

beforeAll(() => {
  app = buildApp(TEST_USER_ID);
  otherApp = buildApp(OTHER_USER_ID);
  adminApp = buildApp(ADMIN_USER_ID, 'admin');
});

async function cleanup() {
  await db.contentList.deleteMany({
    where: { userId: { in: [TEST_USER_ID, OTHER_USER_ID, ADMIN_USER_ID] } }
  });
  await db.content.deleteMany({ where: { title: { startsWith: TEST_PREFIX } } });
}

beforeEach(async () => {
  await cleanup();
  await ensureTestUser(db, TEST_USER_ID, 'user');
  await ensureTestUser(db, OTHER_USER_ID, 'user');
  await ensureTestUser(db, ADMIN_USER_ID, 'admin');
  // 専用 numbered DB は seed されていないので、参照するマスタだけ用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(cleanup);

/** 作品を1件作る。マイリストの関心事はリレーションだけなので最小構成で作る */
async function createContent(suffix: string) {
  return db.content.create({
    data: { title: `${TEST_PREFIX}${suffix}`, contentTypeId: 'manga' }
  });
}

describe('GET /api/content-lists', () => {
  it('初回アクセスでお気に入りリストが自動生成される', async () => {
    const res = await request(app).get('/api/content-lists');

    expect(res.status).toBe(200);
    expect(res.body.lists).toHaveLength(1);
    expect(res.body.lists[0]).toMatchObject({
      name: 'お気に入り',
      isSystem: true,
      isOwner: true,
      isShared: false,
      itemCount: 0
    });
    expect(res.body.items).toEqual([]);
  });

  it('2回呼んでもお気に入りは1件のまま（ensure が冪等）', async () => {
    const first = await request(app).get('/api/content-lists');
    const second = await request(app).get('/api/content-lists');

    expect(second.body.lists).toHaveLength(1);
    expect(second.body.lists[0].id).toBe(first.body.lists[0].id);
  });

  it('お気に入りは常に先頭に並ぶ', async () => {
    await request(app).post('/api/content-lists').send({ name: 'あとで読む' });

    const res = await request(app).get('/api/content-lists');
    expect(res.body.lists.map((l: ContentListDto) => l.name)).toEqual(['お気に入り', 'あとで読む']);
  });
});

describe('POST /api/content-lists', () => {
  it('リストを作成できる', async () => {
    const res = await request(app)
      .post('/api/content-lists')
      .send({ name: '積読', icon: 'bookmark' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: '積読',
      icon: 'bookmark',
      isShared: false,
      isSystem: false,
      isOwner: true,
      itemCount: 0
    });
    expect(typeof res.body.id).toBe('number');
  });

  it('icon 省略時は既定アイコンになる', async () => {
    const res = await request(app).post('/api/content-lists').send({ name: 'アイコンなし' });
    expect(res.status).toBe(201);
    expect(res.body.icon).toBe('list-filter');
  });

  it('同名のリストを複数作れる（名前に一意制約は無い）', async () => {
    const a = await request(app).post('/api/content-lists').send({ name: '同名' });
    const b = await request(app).post('/api/content-lists').send({ name: '同名' });
    expect(b.status).toBe(201);
    expect(b.body.id).not.toBe(a.body.id);
  });

  it('name が空なら 400', async () => {
    const res = await request(app).post('/api/content-lists').send({ name: '' });
    expect(res.status).toBe(400);
  });

  it('name が 50 文字を超えると 400', async () => {
    const res = await request(app)
      .post('/api/content-lists')
      .send({ name: 'あ'.repeat(51) });
    expect(res.status).toBe(400);
  });
});

/** テスト用に通常リストを1件作り、その id を返す */
async function createList(name = 'テストリスト'): Promise<number> {
  const res = await request(app).post('/api/content-lists').send({ name });
  return res.body.id as number;
}

/** お気に入り（システムリスト）の id を返す */
async function favoritesListId(): Promise<number> {
  const res = await request(app).get('/api/content-lists');
  return res.body.lists.find((l: ContentListDto) => l.isSystem).id as number;
}

describe('PATCH /api/content-lists/:id', () => {
  it('名前とアイコンを更新できる', async () => {
    const id = await createList();

    const res = await request(app)
      .patch(`/api/content-lists/${id}`)
      .send({ name: '改名後', icon: 'star' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, name: '改名後', icon: 'star' });
  });

  it('共有フラグを切り替えられる', async () => {
    const id = await createList();

    const on = await request(app).patch(`/api/content-lists/${id}`).send({ isShared: true });
    expect(on.body.isShared).toBe(true);

    const off = await request(app).patch(`/api/content-lists/${id}`).send({ isShared: false });
    expect(off.body.isShared).toBe(false);
  });

  // 「お気に入りは常に個人・共有不可・リネーム不可」の回帰。admin でも通さない
  it('お気に入りはリネームできない（403）', async () => {
    const id = await favoritesListId();
    const res = await request(app).patch(`/api/content-lists/${id}`).send({ name: '改名' });
    expect(res.status).toBe(403);
  });

  it('お気に入りは admin であっても共有できない（403）', async () => {
    const id = await favoritesListId();
    const res = await request(adminApp).patch(`/api/content-lists/${id}`).send({ isShared: true });
    expect(res.status).toBe(403);
  });

  it('他ユーザーの非共有リストは存在を伏せて 404', async () => {
    const id = await createList();
    const res = await request(otherApp)
      .patch(`/api/content-lists/${id}`)
      .send({ name: '乗っ取り' });
    expect(res.status).toBe(404);
  });

  it('他ユーザーの共有リストは閲覧できても編集は 403', async () => {
    const id = await createList();
    await request(app).patch(`/api/content-lists/${id}`).send({ isShared: true });

    const res = await request(otherApp)
      .patch(`/api/content-lists/${id}`)
      .send({ name: '乗っ取り' });
    expect(res.status).toBe(403);
  });

  it('admin は他ユーザーの通常リストを編集できる', async () => {
    const id = await createList();
    const res = await request(adminApp)
      .patch(`/api/content-lists/${id}`)
      .send({ name: '管理者権限' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('管理者権限');
  });
});

describe('DELETE /api/content-lists/:id', () => {
  it('リストを削除できる', async () => {
    const id = await createList();

    const del = await request(app).delete(`/api/content-lists/${id}`);
    expect(del.status).toBe(200);

    const res = await request(app).get('/api/content-lists');
    expect(res.body.lists.map((l: ContentListDto) => l.id)).not.toContain(id);
  });

  it('お気に入りは削除できない（403）', async () => {
    const id = await favoritesListId();
    const res = await request(app).delete(`/api/content-lists/${id}`);
    expect(res.status).toBe(403);
  });

  it('他ユーザーの非共有リストは 404', async () => {
    const id = await createList();
    const res = await request(otherApp).delete(`/api/content-lists/${id}`);
    expect(res.status).toBe(404);
  });
});

describe('リスト項目の追加・削除', () => {
  it('PUT で追加すると GET の items と itemCount に出る', async () => {
    const listId = await createList();
    const content = await createContent('a');

    const put = await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);
    expect(put.status).toBe(200);
    expect(typeof put.body.addedAt).toBe('string');

    const res = await request(app).get('/api/content-lists');
    expect(res.body.items).toContainEqual({
      listId,
      contentId: content.id,
      addedAt: put.body.addedAt
    });
    expect(res.body.lists.find((l: ContentListDto) => l.id === listId).itemCount).toBe(1);
  });

  // 楽観更新のリトライ・連打・複数タブで壊れないことの回帰（POST トグルを選ばなかった理由）
  it('PUT を2回呼んでも addedAt が変わらない（冪等）', async () => {
    const listId = await createList();
    const content = await createContent('b');

    const first = await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);
    const second = await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);

    expect(second.status).toBe(200);
    expect(second.body.addedAt).toBe(first.body.addedAt);

    const res = await request(app).get('/api/content-lists');
    expect(res.body.items.filter((i: { listId: number }) => i.listId === listId)).toHaveLength(1);
  });

  it('DELETE で外れる', async () => {
    const listId = await createList();
    const content = await createContent('c');
    await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);

    const del = await request(app).delete(`/api/content-lists/${listId}/items/${content.id}`);
    expect(del.status).toBe(200);

    const res = await request(app).get('/api/content-lists');
    expect(res.body.items).toEqual([]);
  });

  it('未登録に DELETE しても 200（冪等）', async () => {
    const listId = await createList();
    const content = await createContent('d');
    const del = await request(app).delete(`/api/content-lists/${listId}/items/${content.id}`);
    expect(del.status).toBe(200);
  });

  it('存在しない作品の追加は 404', async () => {
    const listId = await createList();
    const res = await request(app).put(`/api/content-lists/${listId}/items/999999`);
    expect(res.status).toBe(404);
  });

  it('1つの作品を複数リストに入れられる', async () => {
    const a = await createList('リストA');
    const b = await createList('リストB');
    const content = await createContent('multi');

    await request(app).put(`/api/content-lists/${a}/items/${content.id}`);
    await request(app).put(`/api/content-lists/${b}/items/${content.id}`);

    const res = await request(app).get('/api/content-lists');
    const listIds = res.body.items
      .filter((i: { contentId: number }) => i.contentId === content.id)
      .map((i: { listId: number }) => i.listId);
    expect(listIds.sort()).toEqual([a, b].sort());
  });

  it('お気に入りには項目を追加できる（メタ変更ではないため）', async () => {
    const listId = await favoritesListId();
    const content = await createContent('fav');

    const res = await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);
    expect(res.status).toBe(200);
  });

  it('他ユーザーの共有リストには項目を追加できない（403）', async () => {
    const listId = await createList();
    await request(app).patch(`/api/content-lists/${listId}`).send({ isShared: true });
    const content = await createContent('shared');

    const res = await request(otherApp).put(`/api/content-lists/${listId}/items/${content.id}`);
    expect(res.status).toBe(403);
  });

  it('作品を物理削除すると項目も消える（cascade）', async () => {
    const listId = await createList();
    const content = await createContent('cascade');
    await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);

    await db.content.delete({ where: { id: content.id } });

    const res = await request(app).get('/api/content-lists');
    expect(res.body.items).toEqual([]);
  });
});

describe('リスト項目の一括操作', () => {
  it('PUT /items で複数件をまとめて追加できる', async () => {
    const listId = await createList();
    const a = await createContent('bulk-a');
    const b = await createContent('bulk-b');

    const res = await request(app)
      .put(`/api/content-lists/${listId}/items`)
      .send({ contentIds: [a.id, b.id] });

    expect(res.status).toBe(200);
    expect(res.body.itemCount).toBe(2);
  });

  it('既に入っている作品が混ざっていても重複しない', async () => {
    const listId = await createList();
    const a = await createContent('dup-a');
    const b = await createContent('dup-b');
    await request(app).put(`/api/content-lists/${listId}/items/${a.id}`);

    const res = await request(app)
      .put(`/api/content-lists/${listId}/items`)
      .send({ contentIds: [a.id, b.id] });

    expect(res.status).toBe(200);
    expect(res.body.itemCount).toBe(2);
  });

  it('DELETE /items で複数件をまとめて外せる', async () => {
    const listId = await createList();
    const a = await createContent('bulkdel-a');
    const b = await createContent('bulkdel-b');
    await request(app)
      .put(`/api/content-lists/${listId}/items`)
      .send({ contentIds: [a.id, b.id] });

    const res = await request(app)
      .delete(`/api/content-lists/${listId}/items`)
      .send({ contentIds: [a.id, b.id] });

    expect(res.status).toBe(200);
    expect(res.body.itemCount).toBe(0);
  });

  it('contentIds が配列でなければ 400', async () => {
    const listId = await createList();
    const res = await request(app)
      .put(`/api/content-lists/${listId}/items`)
      .send({ contentIds: 'abc' });
    expect(res.status).toBe(400);
  });
});

describe('他ユーザーの共有リスト', () => {
  it('GET に共有リストは出るが items は返らない', async () => {
    const listId = await createList('共有リスト');
    await request(app).patch(`/api/content-lists/${listId}`).send({ isShared: true });
    const content = await createContent('shared-item');
    await request(app).put(`/api/content-lists/${listId}/items/${content.id}`);

    const res = await request(otherApp).get('/api/content-lists');

    const shared = res.body.lists.find((l: ContentListDto) => l.id === listId);
    expect(shared).toMatchObject({ name: '共有リスト', isOwner: false, itemCount: 1 });
    // 中身は /contents?list= で引くもの。チェック判定に使わないので items には載せない
    expect(res.body.items).toEqual([]);
  });

  it('共有していないリストは他ユーザーの GET に出ない', async () => {
    const listId = await createList('非共有');
    const res = await request(otherApp).get('/api/content-lists');
    expect(res.body.lists.map((l: ContentListDto) => l.id)).not.toContain(listId);
  });
});
