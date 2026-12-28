// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { MAX_BOOKMARK_LIST_ITEMS } from '../helpers/bookmarkList/schema';
import { createBookmarkListsRouter } from './bookmarkLists';
import { createBookmarkListItemsRouter } from './bookmarkListItems';

/** ブックマークリストの項目 API。**専用 test270.db**（content / bookmarkList を無条件 deleteMany するため） */
const db = createTestDb('test270.db');

const OWNER = 'bmli-owner';
const OTHER = 'bmli-other';

function buildApp(userId: string, allowedMaturityIds: string[] | null = null): Express {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: userId, role: 'user', allowedMaturityIds, allowUnrated: true }));
  app.use('/api', createBookmarkListsRouter(db));
  app.use('/api', createBookmarkListItemsRouter(db));
  app.use(errorHandler);
  return app;
}

let ownerApp: Express;
let otherApp: Express;
/** 'r18' を見られないユーザー（リストの所有者として使う） */
let restrictedApp: Express;
const RESTRICTED = 'bmli-restricted';

interface ItemShape {
  bookmarkId: number;
  position: number;
  unavailable: string | null;
}

async function cleanup() {
  await db.bookmarkList.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
}

async function seedContent(
  title: string,
  opts: { type?: string; deleted?: boolean; rating?: string } = {}
) {
  return db.content.create({
    data: {
      title,
      contentTypeId: opts.type ?? 'manga',
      maturityRatingId: opts.rating ?? null,
      deletedAt: opts.deleted ? new Date() : null
    }
  });
}

async function seedBookmark(userId: string, contentId: number, over: Record<string, unknown> = {}) {
  return db.contentBookmark.create({
    data: { userId, contentId, fileIndex: 0, positionStart: 1, ...over }
  });
}

const seedList = (userId: string) => db.bookmarkList.create({ data: { userId, name: 'L' } });

async function items(app: Express, listId: number): Promise<ItemShape[]> {
  const res = await request(app).get(`/api/bookmark-lists/${listId}`);
  return res.body.items;
}

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  await ensureTestUser(db, RESTRICTED, 'user');
  for (const [id, name] of [
    ['manga', '漫画'],
    ['audio', '音声'],
    ['video', '動画']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  for (const [id, name] of [
    ['general', '全年齢'],
    ['r18', 'R18']
  ]) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  ownerApp = buildApp(OWNER);
  otherApp = buildApp(OTHER);
  restrictedApp = buildApp(RESTRICTED, ['general']);
});
beforeEach(cleanup);
afterEach(cleanup);

describe('PUT /api/bookmark-lists/:id/items/:bookmarkId', () => {
  it('末尾に追加し、小説の写しを保存する。再度入れても何も変わらない（冪等）', async () => {
    const list = await seedList(OWNER);
    const c = await seedContent('a');
    const b1 = await seedBookmark(OWNER, c.id);
    const b2 = await seedBookmark(OWNER, c.id, { positionStart: 2 });

    const r1 = await request(ownerApp)
      .put(`/api/bookmark-lists/${list.id}/items/${b1.id}`)
      .send({ excerpt: '抜粋', chapterTitle: '第一章' });
    expect(r1.status).toBe(200);
    expect(r1.body).toEqual({ itemCount: 1 });
    await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${b2.id}`).send();
    const again = await request(ownerApp)
      .put(`/api/bookmark-lists/${list.id}/items/${b1.id}`)
      .send({ excerpt: '別' });
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ itemCount: 2 });

    const row = await db.bookmarkListItem.findUnique({
      where: { listId_bookmarkId: { listId: list.id, bookmarkId: b1.id } }
    });
    expect(row).toMatchObject({ position: 0, excerpt: '抜粋', chapterTitle: '第一章' });
    expect((await items(ownerApp, list.id)).map((i) => i.bookmarkId)).toEqual([b1.id, b2.id]);
  });

  it('他人のブックマークは 404、他人のリストにも入れられない', async () => {
    const list = await seedList(OWNER);
    const c = await seedContent('a');
    const foreign = await seedBookmark(OTHER, c.id);
    const mine = await seedBookmark(OWNER, c.id);

    expect(
      (await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${foreign.id}`).send())
        .status
    ).toBe(404);
    expect(
      (await request(otherApp).put(`/api/bookmark-lists/${list.id}/items/${mine.id}`).send()).status
    ).toBe(404);
    expect(await db.bookmarkListItem.count()).toBe(0);
  });

  it('写しが長すぎる・未知のキーは 400', async () => {
    const list = await seedList(OWNER);
    const b = await seedBookmark(OWNER, (await seedContent('a')).id);
    const url = `/api/bookmark-lists/${list.id}/items/${b.id}`;
    expect(
      (
        await request(ownerApp)
          .put(url)
          .send({ excerpt: 'あ'.repeat(501) })
      ).status
    ).toBe(400);
    expect(
      (
        await request(ownerApp)
          .put(url)
          .send({ chapterTitle: 'あ'.repeat(201) })
      ).status
    ).toBe(400);
    expect((await request(ownerApp).put(url).send({ x: 1 })).status).toBe(400);
  });

  it('1 リスト 1000 件の上限を超えると 400（既に入っているものは冪等のまま）', async () => {
    const list = await seedList(OWNER);
    const c = await seedContent('a');
    await db.contentBookmark.createMany({
      data: Array.from({ length: MAX_BOOKMARK_LIST_ITEMS + 1 }, (_, i) => ({
        userId: OWNER,
        contentId: c.id,
        fileIndex: 0,
        positionStart: i
      }))
    });
    const bms = await db.contentBookmark.findMany({ orderBy: { id: 'asc' }, select: { id: true } });
    await db.bookmarkListItem.createMany({
      data: bms
        .slice(0, MAX_BOOKMARK_LIST_ITEMS)
        .map((b, position) => ({ listId: list.id, bookmarkId: b.id, position }))
    });

    const over = await request(ownerApp)
      .put(`/api/bookmark-lists/${list.id}/items/${bms[MAX_BOOKMARK_LIST_ITEMS]!.id}`)
      .send();
    expect(over.status).toBe(400);
    // 画面が専用の文言を出せるよう、上限だと分かる印を付ける
    expect(over.body.code).toBe('bookmark_list_full');
    const existing = await request(ownerApp)
      .put(`/api/bookmark-lists/${list.id}/items/${bms[0]!.id}`)
      .send();
    expect(existing.status).toBe(200);
  });
});

describe('DELETE /api/bookmark-lists/:id/items/:bookmarkId', () => {
  it('外す。入っていなくても成功し、position の穴は詰めない', async () => {
    const list = await seedList(OWNER);
    const c = await seedContent('a');
    const bs = [await seedBookmark(OWNER, c.id), await seedBookmark(OWNER, c.id)];
    const b3 = await seedBookmark(OWNER, c.id);
    for (const b of [...bs, b3]) {
      await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${b.id}`).send();
    }

    const res = await request(ownerApp).delete(`/api/bookmark-lists/${list.id}/items/${bs[0]!.id}`);
    expect(res.body).toEqual({ itemCount: 2 });
    expect(
      (await request(ownerApp).delete(`/api/bookmark-lists/${list.id}/items/${bs[0]!.id}`)).status
    ).toBe(200);
    expect((await items(ownerApp, list.id)).map((i) => i.position)).toEqual([1, 2]);
  });

  it('他人は外せない（404）', async () => {
    const list = await seedList(OWNER);
    const b = await seedBookmark(OWNER, (await seedContent('a')).id);
    await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${b.id}`).send();
    expect(
      (await request(otherApp).delete(`/api/bookmark-lists/${list.id}/items/${b.id}`)).status
    ).toBe(404);
    expect(await db.bookmarkListItem.count()).toBe(1);
  });
});

describe('他人の共有リストへの書き込み', () => {
  async function shared(isShared: boolean) {
    const list = await db.bookmarkList.create({ data: { userId: OWNER, name: 'L', isShared } });
    const mine = await seedBookmark(OTHER, (await seedContent('a')).id);
    const theirs = await seedBookmark(OWNER, (await seedContent('b')).id);
    await db.bookmarkListItem.create({
      data: { listId: list.id, bookmarkId: theirs.id, position: 0 }
    });
    return { list, mine, theirs };
  }

  it.each([
    [true, 403],
    [false, 404]
  ])('共有=%s なら PUT / DELETE / reorder は %i（変わらない）', async (isShared, status) => {
    const { list, mine, theirs } = await shared(isShared);
    const base = `/api/bookmark-lists/${list.id}`;
    expect((await request(otherApp).put(`${base}/items/${mine.id}`).send()).status).toBe(status);
    expect((await request(otherApp).delete(`${base}/items/${theirs.id}`)).status).toBe(status);
    expect(
      (
        await request(otherApp)
          .put(`${base}/reorder`)
          .send({ bookmarkIds: [theirs.id] })
      ).status
    ).toBe(status);
    expect(await db.bookmarkListItem.count()).toBe(1);
  });
});

describe('PUT /api/bookmark-lists/:id/reorder', () => {
  it('指定順に 0 から振り直し、無い id は無視、含まれない項目は後ろへ', async () => {
    const list = await seedList(OWNER);
    const c = await seedContent('a');
    const [a, b, d, e] = [
      await seedBookmark(OWNER, c.id),
      await seedBookmark(OWNER, c.id),
      await seedBookmark(OWNER, c.id),
      await seedBookmark(OWNER, c.id)
    ] as const;
    for (const x of [a, b, d, e]) {
      await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${x.id}`).send();
    }

    const res = await request(ownerApp)
      .put(`/api/bookmark-lists/${list.id}/reorder`)
      .send({ bookmarkIds: [e.id, 999999, b.id] });
    expect(res.status).toBe(200);
    const got = await items(ownerApp, list.id);
    expect(got.map((i) => i.bookmarkId)).toEqual([e.id, b.id, a.id, d.id]);
    expect(got.map((i) => i.position)).toEqual([0, 1, 2, 3]);
  });

  it('他人は並べ替えられない（404）・不正な body は 400', async () => {
    const list = await seedList(OWNER);
    expect(
      (
        await request(otherApp)
          .put(`/api/bookmark-lists/${list.id}/reorder`)
          .send({ bookmarkIds: [] })
      ).status
    ).toBe(404);
    expect(
      (await request(ownerApp).put(`/api/bookmark-lists/${list.id}/reorder`).send({ ids: [] }))
        .status
    ).toBe(400);
  });
});

describe('GET /api/bookmark-lists/memberships/:bookmarkId', () => {
  it('自分のリストのうち、そのブックマークを含むものだけを返す（他人の共有リストは含まない）', async () => {
    const c = await seedContent('a');
    const b = await seedBookmark(OWNER, c.id);
    const l1 = await seedList(OWNER);
    await seedList(OWNER);
    const foreign = await db.bookmarkList.create({
      data: { userId: OTHER, name: 'L', isShared: true }
    });
    await db.bookmarkListItem.createMany({
      data: [
        { listId: l1.id, bookmarkId: b.id, position: 0 },
        { listId: foreign.id, bookmarkId: b.id, position: 0 }
      ]
    });

    const res = await request(ownerApp).get(`/api/bookmark-lists/memberships/${b.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ listIds: [l1.id] });
  });
});

describe('GET /api/bookmark-lists/:id', () => {
  it('並び順どおりに項目を返し、作品は 1 回だけ載せる。他人のリストは 404', async () => {
    const list = await seedList(OWNER);
    const c1 = await seedContent('one');
    const c2 = await seedContent('two');
    const a = await seedBookmark(OWNER, c1.id, { comment: 'メモ' });
    const b = await seedBookmark(OWNER, c2.id);
    const d = await seedBookmark(OWNER, c1.id, { positionStart: 9 });
    for (const x of [b, a, d]) {
      await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${x.id}`).send();
    }

    const res = await request(ownerApp).get(`/api/bookmark-lists/${list.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: list.id,
      itemCount: 3,
      isOwner: true,
      hiddenCount: 0
    });
    expect(res.body.items.map((i: ItemShape) => i.bookmarkId)).toEqual([b.id, a.id, d.id]);
    expect(res.body.items[1]).toMatchObject({
      contentId: c1.id,
      comment: 'メモ',
      kind: 'position',
      unavailable: null
    });
    expect(res.body.contents.map((c: { id: number }) => c.id).sort()).toEqual(
      [c1.id, c2.id].sort()
    );
    expect(res.body.files).toEqual([]);
    expect((await request(otherApp).get(`/api/bookmark-lists/${list.id}`)).status).toBe(404);
  });

  it('論理削除は deleted、閲覧制限で見えない作品は hidden（行は残り作品は載せない）', async () => {
    const list = await seedList(RESTRICTED);
    const ok = await seedContent('ok', { rating: 'general' });
    const gone = await seedContent('gone', { deleted: true });
    const hidden = await seedContent('hidden', { rating: 'r18' });
    const bs = [
      await seedBookmark(RESTRICTED, ok.id),
      await seedBookmark(RESTRICTED, gone.id),
      await seedBookmark(RESTRICTED, hidden.id)
    ];
    for (const x of bs) {
      await request(restrictedApp).put(`/api/bookmark-lists/${list.id}/items/${x.id}`).send();
    }

    const res = await request(restrictedApp).get(`/api/bookmark-lists/${list.id}`);
    expect(res.body.items.map((i: ItemShape) => i.unavailable)).toEqual([
      null,
      'deleted',
      'hidden'
    ]);
    expect(res.body.contents.map((c: { id: number }) => c.id)).toEqual([ok.id]);
  });

  it('他人の非共有リストは 404、共有なら読めて他人のコメントも返る', async () => {
    const list = await seedList(OWNER);
    const b = await seedBookmark(OWNER, (await seedContent('a')).id, { comment: '他人のメモ' });
    await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${b.id}`).send();
    expect((await request(otherApp).get(`/api/bookmark-lists/${list.id}`)).status).toBe(404);

    await db.bookmarkList.update({ where: { id: list.id }, data: { isShared: true } });
    const res = await request(otherApp).get(`/api/bookmark-lists/${list.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ isOwner: false, hiddenCount: 0 });
    expect(res.body.items[0].comment).toBe('他人のメモ');
  });

  describe('年齢制限のあるユーザーが他人の共有リストを見る', () => {
    async function setup() {
      const list = await db.bookmarkList.create({
        data: { userId: OWNER, name: 'L', isShared: true }
      });
      const ok = await seedContent('ok', { rating: 'general' });
      const r18 = await seedContent('r18', { rating: 'r18' });
      const r18audio = await seedContent('r18a', { type: 'audio', rating: 'r18' });
      const goneOk = await seedContent('goneOk', { deleted: true, rating: 'general' });
      const goneR18 = await seedContent('goneR18', { deleted: true, rating: 'r18' });
      await db.contentFile.create({
        data: { contentId: r18audio.id, fileIndex: 0, fileName: 'secret.mp3', length: 1 }
      });
      const bs = [
        await seedBookmark(OWNER, ok.id),
        await seedBookmark(OWNER, r18.id, { comment: '秘密' }),
        await seedBookmark(OWNER, r18audio.id, { fileName: 'secret.mp3' }),
        await seedBookmark(OWNER, goneOk.id),
        await seedBookmark(OWNER, goneR18.id, { comment: '消した秘密' })
      ];
      await db.bookmarkListItem.createMany({
        data: bs.map((b, position) => ({ listId: list.id, bookmarkId: b.id, position }))
      });
      return { list, ok, bs };
    }

    it('見えない項目（削除済み + 制限も含む）は items / contents / files から消え hiddenCount に数える', async () => {
      const { list, ok, bs } = await setup();
      const res = await request(restrictedApp).get(`/api/bookmark-lists/${list.id}`);
      expect(res.body.hiddenCount).toBe(3);
      expect(res.body.items.map((i: ItemShape) => [i.bookmarkId, i.unavailable])).toEqual([
        [bs[0].id, null],
        [bs[3].id, 'deleted']
      ]);
      expect(res.body.contents.map((c: { id: number }) => c.id)).toEqual([ok.id]);
      expect(res.body.files).toEqual([]);
      expect(JSON.stringify(res.body)).not.toMatch(/秘密|secret\.mp3/);
    });

    it('件数（itemCount）は一覧・詳細とも見えない項目を除いた数にする（件数から制限の作品の数が漏れない）', async () => {
      const { list } = await setup();
      const lists = await request(restrictedApp).get('/api/bookmark-lists');
      expect(lists.body.find((l: { id: number }) => l.id === list.id).itemCount).toBe(2);
      const detail = await request(restrictedApp).get(`/api/bookmark-lists/${list.id}`);
      expect(detail.body.itemCount).toBe(2);
    });

    it('持ち主の件数は年齢制限に関係なく全件', async () => {
      const { list } = await setup();
      const ownerRestricted = buildApp(OWNER, ['general']);
      const lists = await request(ownerRestricted).get('/api/bookmark-lists');
      expect(lists.body.find((l: { id: number }) => l.id === list.id).itemCount).toBe(5);
      const detail = await request(ownerRestricted).get(`/api/bookmark-lists/${list.id}`);
      expect(detail.body.itemCount).toBe(5);
    });

    it('持ち主自身には hidden の行が残り、hiddenCount は 0', async () => {
      const { list } = await setup();
      const ownerRestricted = buildApp(OWNER, ['general']);
      const res = await request(ownerRestricted).get(`/api/bookmark-lists/${list.id}`);
      expect(res.body.hiddenCount).toBe(0);
      expect(res.body.items.map((i: ItemShape) => i.unavailable)).toEqual([
        null,
        'hidden',
        'hidden',
        'deleted',
        'deleted'
      ]);
    });
  });

  it('音声の項目はファイルの曲情報を files に 1 回ずつ載せる', async () => {
    const list = await seedList(OWNER);
    const c = await seedContent('album', { type: 'audio' });
    await db.contentFile.createMany({
      data: [
        { contentId: c.id, fileIndex: 0, fileName: '0001.mp3', length: 1000, trackTitle: 'T0' },
        {
          contentId: c.id,
          fileIndex: 1,
          fileName: '0002.mp3',
          length: 2000,
          trackTitle: 'T1',
          trackArtist: 'A',
          originalName: 'orig.mp3'
        }
      ]
    });
    const p1 = await seedBookmark(OWNER, c.id, { fileIndex: 1, positionStart: 10 });
    const p2 = await seedBookmark(OWNER, c.id, { fileIndex: 1, positionStart: 20 });
    for (const x of [p1, p2]) {
      await request(ownerApp).put(`/api/bookmark-lists/${list.id}/items/${x.id}`).send();
    }

    const res = await request(ownerApp).get(`/api/bookmark-lists/${list.id}`);
    expect(res.body.files).toEqual([
      {
        contentId: c.id,
        fileIndex: 1,
        fileName: '0002.mp3',
        durationMs: 2000,
        trackTitle: 'T1',
        trackArtist: 'A',
        originalName: 'orig.mp3'
      }
    ]);
  });
});

describe('PUT /api/bookmark-lists/excerpts', () => {
  const put = (app: Express, body: object) =>
    request(app).put('/api/bookmark-lists/excerpts').send(body);
  const addItem = (
    listId: number,
    bookmarkId: number,
    excerpt: string | null,
    chapterTitle: string | null
  ) =>
    db.bookmarkListItem.create({
      data: { listId, bookmarkId, position: 0, excerpt, chapterTitle }
    });
  const read = (listId: number, bookmarkId: number) =>
    db.bookmarkListItem.findUniqueOrThrow({ where: { listId_bookmarkId: { listId, bookmarkId } } });

  it('自分のリストの項目の抜粋・章名を更新し、chapterTitle は null にもできる', async () => {
    const c = await seedContent('n');
    const b = await seedBookmark(OWNER, c.id);
    const list = await seedList(OWNER);
    await addItem(list.id, b.id, '旧', '旧章');
    const res = await put(ownerApp, {
      contentId: c.id,
      items: [{ bookmarkId: b.id, excerpt: '新', chapterTitle: null }]
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ updated: 1 });
    expect(await read(list.id, b.id)).toMatchObject({ excerpt: '新', chapterTitle: null });
  });

  it('複数リストに入った同じブックマークは全部更新する', async () => {
    const c = await seedContent('n');
    const b = await seedBookmark(OWNER, c.id);
    const l1 = await seedList(OWNER);
    const l2 = await seedList(OWNER);
    await addItem(l1.id, b.id, 'x', null);
    await addItem(l2.id, b.id, 'y', null);
    const res = await put(ownerApp, {
      contentId: c.id,
      items: [{ bookmarkId: b.id, excerpt: 'z', chapterTitle: '章' }]
    });
    expect(res.body).toEqual({ updated: 2 });
    expect((await read(l1.id, b.id)).excerpt).toBe('z');
    expect((await read(l2.id, b.id)).chapterTitle).toBe('章');
  });

  it('変化の無い行は書かない（updated: 0）', async () => {
    const c = await seedContent('n');
    const b = await seedBookmark(OWNER, c.id);
    const list = await seedList(OWNER);
    await addItem(list.id, b.id, 'a', '章');
    const res = await put(ownerApp, {
      contentId: c.id,
      items: [{ bookmarkId: b.id, excerpt: 'a', chapterTitle: '章' }]
    });
    expect(res.body).toEqual({ updated: 0 });
  });

  it('他人のブックマーク・他人のリスト・別作品の id は黙って無視する', async () => {
    const c = await seedContent('n');
    const c2 = await seedContent('m');
    const otherBm = await seedBookmark(OTHER, c.id);
    const otherList = await seedList(OTHER);
    await addItem(otherList.id, otherBm.id, 'o', null);
    // 自分のブックマークが他人のリストに入っているケースは作れないが、別作品は作れる
    const mine2 = await seedBookmark(OWNER, c2.id);
    const myList = await seedList(OWNER);
    await addItem(myList.id, mine2.id, 'm', null);

    const res = await put(ownerApp, {
      contentId: c.id,
      items: [
        { bookmarkId: otherBm.id, excerpt: 'X', chapterTitle: null },
        { bookmarkId: mine2.id, excerpt: 'X', chapterTitle: null }
      ]
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ updated: 0 });
    expect((await read(otherList.id, otherBm.id)).excerpt).toBe('o');
    expect((await read(myList.id, mine2.id)).excerpt).toBe('m');
  });

  it('スキーマ違反は 400（長すぎる・未知キー・contentId 欠落）', async () => {
    const ok = { bookmarkId: 1, excerpt: 'a', chapterTitle: null };
    expect(
      (await put(ownerApp, { contentId: 1, items: [{ ...ok, excerpt: 'a'.repeat(501) }] })).status
    ).toBe(400);
    expect(
      (await put(ownerApp, { contentId: 1, items: [{ ...ok, chapterTitle: 'a'.repeat(201) }] }))
        .status
    ).toBe(400);
    expect((await put(ownerApp, { contentId: 1, items: [], extra: 1 })).status).toBe(400);
    expect((await put(ownerApp, { items: [ok] })).status).toBe(400);
  });
});
