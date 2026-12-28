// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDb } from '../test/createTestApp';
import { stubAuth, ensureTestUser } from '../test/stubAuth';
import { createPlaylistsRouter } from './playlists';

/**
 * プレイリストの詳細取得と項目の全置換。**専用 test122.db**（playlist / content を
 * 無条件 deleteMany するため。同型の playlists.test.ts とも DB を分ける）。
 */
const db = createTestDb('test122.db');

const OWNER = 'pl-items-owner';
const OTHER = 'pl-items-other';

function buildApp(userId: string, allowedMaturityIds: string[] | null = null): Express {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: userId, role: 'user', allowedMaturityIds, allowUnrated: true }));
  app.use('/api', createPlaylistsRouter(db));
  return app;
}

let ownerApp: Express;
let otherApp: Express;
/** 'r18' を見られないユーザー。共有プレイリスト経由の漏れを塞げているかの検証に使う */
let restrictedApp: Express;

interface ItemDto {
  id: number;
  contentId: number;
  fileIndex: number;
  fileName: string | null;
  position: number;
}
interface ContentDtoShape {
  id: number;
  title: string;
}

async function cleanup() {
  await db.playlist.deleteMany();
  await db.content.deleteMany();
}

async function seedContent(title: string, opts: { deleted?: boolean; rating?: string } = {}) {
  return db.content.create({
    data: {
      title,
      contentTypeId: 'audio',
      maturityRatingId: opts.rating ?? null,
      deletedAt: opts.deleted ? new Date() : null
    }
  });
}

async function seedPlaylist(userId: string, isShared = false) {
  return db.playlist.create({ data: { userId, name: 'テスト', isShared } });
}

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  // db push 直後の DB はマスタが空。FK が要求する行を用意する（audio だけでなく video も使う）
  for (const [id, name] of [
    ['audio', '音声'],
    ['voice', 'ボイス'],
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
  restrictedApp = buildApp(OTHER, ['general']);
});

beforeEach(cleanup);
afterEach(cleanup);

describe('PUT /api/playlists/:id/items', () => {
  it('項目を全置換し position を 0 起点で振る', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('アルバム');

    const res = await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 2, fileName: 'c.mp3' },
          { contentId: c.id, fileIndex: 0, fileName: 'a.mp3' }
        ]
      });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ itemCount: 2 });

    const rows = await db.playlistItem.findMany({
      where: { playlistId: pl.id },
      orderBy: { position: 'asc' }
    });
    // 送信された順がそのまま position になる（fileIndex 順に並べ直したりしない）
    expect(rows.map((r) => [r.fileIndex, r.position])).toEqual([
      [2, 0],
      [0, 1]
    ]);
  });

  it('2回目の PUT で前回の項目が残らない（全置換）', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    const send = (fileIndex: number) =>
      request(ownerApp)
        .put(`/api/playlists/${pl.id}/items`)
        .send({ items: [{ contentId: c.id, fileIndex }] });

    await send(0);
    await send(5);
    const rows = await db.playlistItem.findMany({ where: { playlistId: pl.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].fileIndex).toBe(5);
  });

  /**
   * @@unique([playlistId, contentId, fileIndex]) があるので、重複を含む配列をそのまま
   * createMany へ渡すと P2002 で 500 になる（SQLite に skipDuplicates は無い）。
   * 先頭優先で畳む＝「並べ替えたつもりが後ろへ飛ぶ」を避ける。
   */
  it('重複を含む入力でも 500 にならず先頭優先で畳む', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    const res = await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 0, fileName: '先.mp3' },
          { contentId: c.id, fileIndex: 1, fileName: 'b.mp3' },
          { contentId: c.id, fileIndex: 0, fileName: '後.mp3' }
        ]
      });
    expect(res.status).toBe(200);
    expect(res.body.itemCount).toBe(2);
    const first = await db.playlistItem.findFirst({ where: { playlistId: pl.id, fileIndex: 0 } });
    expect(first!.fileName).toBe('先.mp3');
  });

  it('fileName は NFC で保存される', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    const nfd = 'バラード.mp3'.normalize('NFD');
    const nfc = 'バラード.mp3'.normalize('NFC');
    expect(nfd).not.toBe(nfc);

    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({ items: [{ contentId: c.id, fileIndex: 0, fileName: nfd }] });

    const row = await db.playlistItem.findFirst({ where: { playlistId: pl.id } });
    expect(row!.fileName).toBe(nfc);
  });

  it('存在しない作品と論理削除済みの作品は黙って捨てる', async () => {
    const pl = await seedPlaylist(OWNER);
    const alive = await seedContent('生きてる');
    const dead = await seedContent('消えた', { deleted: true });

    const res = await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: alive.id, fileIndex: 0 },
          { contentId: dead.id, fileIndex: 0 },
          { contentId: 999999, fileIndex: 0 }
        ]
      });
    expect(res.body.itemCount).toBe(1);
  });

  it('空配列で全消しできる', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({ items: [{ contentId: c.id, fileIndex: 0 }] });

    const res = await request(ownerApp).put(`/api/playlists/${pl.id}/items`).send({ items: [] });
    expect(res.body).toEqual({ itemCount: 0 });
    expect(await db.playlistItem.count({ where: { playlistId: pl.id } })).toBe(0);
  });

  it('他人のプレイリストへは書けない（共有は 403 / 非共有は 404）', async () => {
    const shared = await seedPlaylist(OWNER, true);
    const priv = await seedPlaylist(OWNER, false);
    expect(
      (await request(otherApp).put(`/api/playlists/${shared.id}/items`).send({ items: [] })).status
    ).toBe(403);
    expect(
      (await request(otherApp).put(`/api/playlists/${priv.id}/items`).send({ items: [] })).status
    ).toBe(404);
  });

  it('501 件は 400（上限は作品数ではなくトラック数）', async () => {
    const pl = await seedPlaylist(OWNER);
    const items = Array.from({ length: 501 }, (_, i) => ({ contentId: 1, fileIndex: i }));
    const res = await request(ownerApp).put(`/api/playlists/${pl.id}/items`).send({ items });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/playlists/:id', () => {
  it('items を position 順で返し、作品は重複排除して contents に載せる', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('アルバム');
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 0 },
          { contentId: c.id, fileIndex: 1 },
          { contentId: c.id, fileIndex: 2 }
        ]
      });

    const res = await request(ownerApp).get(`/api/playlists/${pl.id}`);
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: ItemDto) => i.position)).toEqual([0, 1, 2]);
    // 3項目でも作品は1件しか載らない（同じアルバムの DTO を3回繰り返さない）
    expect(res.body.contents).toHaveLength(1);
    expect(res.body.contents[0].title).toBe('アルバム');
  });

  it('メタ（name / itemCount / isOwner）も一緒に返す', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({ items: [{ contentId: c.id, fileIndex: 0 }] });

    const res = await request(ownerApp).get(`/api/playlists/${pl.id}`);
    expect(res.body).toMatchObject({ id: pl.id, name: 'テスト', isOwner: true, itemCount: 1 });
  });

  it('空のプレイリストは items も contents も空配列', async () => {
    const pl = await seedPlaylist(OWNER);
    const res = await request(ownerApp).get(`/api/playlists/${pl.id}`);
    expect(res.body.items).toEqual([]);
    expect(res.body.contents).toEqual([]);
  });

  it('他人の共有プレイリストは読めて isOwner=false', async () => {
    const pl = await seedPlaylist(OWNER, true);
    const res = await request(otherApp).get(`/api/playlists/${pl.id}`);
    expect(res.status).toBe(200);
    expect(res.body.isOwner).toBe(false);
  });

  it('他人の非共有プレイリストは 404', async () => {
    const pl = await seedPlaylist(OWNER, false);
    expect((await request(otherApp).get(`/api/playlists/${pl.id}`)).status).toBe(404);
  });

  /**
   * 項目の行は論理削除では消さない（復元したら戻る）ので、落とす責務は取得側にある。
   * items には残るが contents には出ない＝クライアントは「欠番」として描ける。
   */
  it('論理削除された作品は items に残るが contents には出ない', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('あとで消す');
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({ items: [{ contentId: c.id, fileIndex: 0 }] });
    await db.content.update({ where: { id: c.id }, data: { deletedAt: new Date() } });

    const res = await request(ownerApp).get(`/api/playlists/${pl.id}`);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.contents).toEqual([]);
  });

  /**
   * 共有プレイリストは他人が開くので、**作品は閲覧者の権限で解決する**必要がある。
   * 所有者の権限で代理実行すると、共有経由でレーティング制限が漏れる。
   */
  it('視聴制限のあるユーザーには制限作品のメタデータを返さない', async () => {
    const pl = await seedPlaylist(OWNER, true);
    const ok = await seedContent('全年齢', { rating: 'general' });
    const ng = await seedContent('R18', { rating: 'r18' });
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: ok.id, fileIndex: 0 },
          { contentId: ng.id, fileIndex: 0 }
        ]
      });

    // 所有者は両方見える
    const asOwner = await request(ownerApp).get(`/api/playlists/${pl.id}`);
    expect(asOwner.body.contents).toHaveLength(2);

    // 制限ユーザーは items は2件見えるが contents は1件だけ
    const asRestricted = await request(restrictedApp).get(`/api/playlists/${pl.id}`);
    expect(asRestricted.body.items).toHaveLength(2);
    expect(asRestricted.body.contents.map((c: ContentDtoShape) => c.title)).toEqual(['全年齢']);
  });

  it('数値でない id は 400', async () => {
    expect((await request(ownerApp).get('/api/playlists/abc')).status).toBe(400);
  });
});

describe('POST /api/playlists/:id/items', () => {
  const put = (plId: number, items: unknown[]) =>
    request(ownerApp).put(`/api/playlists/${plId}/items`).send({ items });

  it('末尾に追加し position は既存の最大値の次から振る', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    await put(pl.id, [{ contentId: c.id, fileIndex: 0 }]);

    const res = await request(ownerApp)
      .post(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 1 },
          { contentId: c.id, fileIndex: 2 }
        ]
      });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ itemCount: 3 });

    const rows = await db.playlistItem.findMany({
      where: { playlistId: pl.id },
      orderBy: { position: 'asc' }
    });
    expect(rows.map((r) => [r.fileIndex, r.position])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2]
    ]);
  });

  // 同じトラックを2回押しても増えない（@@unique を 409 で見せずに冪等へ倒す）
  it('既に入っているトラックは黙って飛ばす', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    await put(pl.id, [{ contentId: c.id, fileIndex: 0 }]);

    const res = await request(ownerApp)
      .post(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 0 },
          { contentId: c.id, fileIndex: 1 }
        ]
      });
    expect(res.body.itemCount).toBe(2);
  });

  it('存在しない作品は黙って捨てる', async () => {
    const pl = await seedPlaylist(OWNER);
    const res = await request(ownerApp)
      .post(`/api/playlists/${pl.id}/items`)
      .send({ items: [{ contentId: 999999, fileIndex: 0 }] });
    expect(res.body.itemCount).toBe(0);
  });

  it('他人のプレイリストへは追加できない（共有は 403 / 非共有は 404）', async () => {
    const shared = await seedPlaylist(OWNER, true);
    const priv = await seedPlaylist(OWNER, false);
    expect(
      (await request(otherApp).post(`/api/playlists/${shared.id}/items`).send({ items: [] })).status
    ).toBe(403);
    expect(
      (await request(otherApp).post(`/api/playlists/${priv.id}/items`).send({ items: [] })).status
    ).toBe(404);
  });
});

describe('DELETE /api/playlists/:id/items/:itemId', () => {
  it('項目を1件消す', async () => {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 0 },
          { contentId: c.id, fileIndex: 1 }
        ]
      });
    const target = await db.playlistItem.findFirst({ where: { playlistId: pl.id, fileIndex: 0 } });

    const res = await request(ownerApp).delete(`/api/playlists/${pl.id}/items/${target!.id}`);
    expect(res.body).toEqual({ itemCount: 1 });
  });

  /**
   * playlistId を条件に含めないと、他人のプレイリストの項目 id を渡すだけで消せてしまう
   * （認可は「このプレイリストを編集できるか」しか見ていないため）。
   */
  it('他のプレイリストの項目 id では消せない', async () => {
    const mine = await seedPlaylist(OWNER);
    const theirs = await seedPlaylist(OTHER);
    const c = await seedContent('a');
    const victim = await db.playlistItem.create({
      data: { playlistId: theirs.id, contentId: c.id, fileIndex: 0, position: 0 }
    });

    const res = await request(ownerApp).delete(`/api/playlists/${mine.id}/items/${victim.id}`);
    expect(res.status).toBe(200);
    expect(await db.playlistItem.count({ where: { id: victim.id } })).toBe(1);
  });

  it('入っていない id を消しても成功扱い（冪等）', async () => {
    const pl = await seedPlaylist(OWNER);
    const res = await request(ownerApp).delete(`/api/playlists/${pl.id}/items/999999`);
    expect(res.body).toEqual({ itemCount: 0 });
  });

  it('数値でない itemId は 400', async () => {
    const pl = await seedPlaylist(OWNER);
    expect((await request(ownerApp).delete(`/api/playlists/${pl.id}/items/abc`)).status).toBe(400);
  });
});

describe('PUT /api/playlists/:id/items/reorder', () => {
  async function seedThree() {
    const pl = await seedPlaylist(OWNER);
    const c = await seedContent('a');
    await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items`)
      .send({
        items: [
          { contentId: c.id, fileIndex: 0 },
          { contentId: c.id, fileIndex: 1 },
          { contentId: c.id, fileIndex: 2 }
        ]
      });
    const rows = await db.playlistItem.findMany({
      where: { playlistId: pl.id },
      orderBy: { position: 'asc' }
    });
    return { pl, rows };
  }

  it('配列の順に position を振り直す', async () => {
    const { pl, rows } = await seedThree();
    const res = await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items/reorder`)
      .send({ ids: [rows[2].id, rows[0].id, rows[1].id] });
    expect(res.status).toBe(200);

    const after = await db.playlistItem.findMany({
      where: { playlistId: pl.id },
      orderBy: { position: 'asc' }
    });
    expect(after.map((r) => r.fileIndex)).toEqual([2, 0, 1]);
  });

  // 複数タブ・古い画面からの送信で普通に起きるので、全体を失敗させない
  it('他のプレイリストの項目 id が混ざっても自分の分だけ詰めて反映する', async () => {
    const { pl, rows } = await seedThree();
    const theirs = await seedPlaylist(OTHER);
    const c = await seedContent('b');
    const outsider = await db.playlistItem.create({
      data: { playlistId: theirs.id, contentId: c.id, fileIndex: 0, position: 9 }
    });

    const res = await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items/reorder`)
      .send({ ids: [outsider.id, rows[1].id, rows[0].id, rows[2].id] });
    expect(res.status).toBe(200);

    const after = await db.playlistItem.findMany({
      where: { playlistId: pl.id },
      orderBy: { position: 'asc' }
    });
    expect(after.map((r) => r.fileIndex)).toEqual([1, 0, 2]);
    // 他人の分は触らない
    expect((await db.playlistItem.findUnique({ where: { id: outsider.id } }))!.position).toBe(9);
  });

  it('reorder は :itemId ルートに食われない', async () => {
    const pl = await seedPlaylist(OWNER);
    const res = await request(ownerApp)
      .put(`/api/playlists/${pl.id}/items/reorder`)
      .send({ ids: [] });
    expect(res.status).toBe(200);
  });

  it('他人のプレイリストは並べ替えできない', async () => {
    const shared = await seedPlaylist(OWNER, true);
    expect(
      (await request(otherApp).put(`/api/playlists/${shared.id}/items/reorder`).send({ ids: [] }))
        .status
    ).toBe(403);
  });
});
