// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../test/createTestApp';
import { ensureTestUser } from '../test/stubAuth';
import { HttpError } from './HttpError';
import {
  parsePlaylistIdParam,
  requireReadablePlaylist,
  requireWritablePlaylist
} from './playlistAccess';

/**
 * プレイリストの認可。**専用 test120.db**（playlist を無条件 deleteMany するため、
 * 共有 test.db だと並走中の他ファイルを巻き添えにする）。
 *
 * 最重要の回帰は「**admin であっても他人のプレイリストは編集できない**」。
 * ContentList の requireWritableList は `|| isAdmin` を持つので、そちらをコピーすると
 * 設計（編集は所有者のみ）が静かに破れる。破れた状態でも contentLists 側のテストを
 * 一緒に写すと green になってしまうため、ここで明示的に固定する。
 */
const db = createTestDb('test120.db');

const OWNER = 'playlist-access-owner';
const OTHER = 'playlist-access-other';
const ADMIN = 'playlist-access-admin';

async function cleanup() {
  await db.playlist.deleteMany();
}

async function createPlaylist(userId: string, isShared: boolean, name = 'テスト') {
  const row = await db.playlist.create({ data: { userId, name, isShared } });
  return row.id;
}

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  await ensureTestUser(db, ADMIN, 'admin');
});

beforeEach(cleanup);
afterEach(cleanup);

describe('parsePlaylistIdParam', () => {
  it('正の整数の文字列を数値にする', () => {
    expect(parsePlaylistIdParam('12')).toBe(12);
  });

  // Express の params は string[] にもなり得る（?id=a&id=b）。as string を撒かないための入口
  it.each([
    ['配列', ['1']],
    ['空文字', ''],
    ['未指定', undefined],
    ['0', '0'],
    ['負数', '-1'],
    ['小数', '1.5'],
    ['数値でない', 'order']
  ])('%s は 400 にする', (_label, raw) => {
    expect(() => parsePlaylistIdParam(raw)).toThrow(HttpError);
  });
});

describe('requireReadablePlaylist', () => {
  it('自分のプレイリストは読める', async () => {
    const id = await createPlaylist(OWNER, false);
    await expect(requireReadablePlaylist(db, id, OWNER)).resolves.toMatchObject({ id });
  });

  it('他人の共有プレイリストは読める', async () => {
    const id = await createPlaylist(OWNER, true);
    await expect(requireReadablePlaylist(db, id, OTHER)).resolves.toMatchObject({ id });
  });

  // 非共有は「権限が無い」ではなく「無い」として返す（存在自体を伏せる）
  it('他人の非共有プレイリストは 404 にする', async () => {
    const id = await createPlaylist(OWNER, false);
    await expect(requireReadablePlaylist(db, id, OTHER)).rejects.toThrow(HttpError);
  });

  it('存在しない id は 404 にする', async () => {
    await expect(requireReadablePlaylist(db, 999999, OWNER)).rejects.toThrow(HttpError);
  });

  it('作成者名と項目数を同じクエリで返す', async () => {
    const id = await createPlaylist(OWNER, false);
    const row = await requireReadablePlaylist(db, id, OWNER);
    expect(row.user.username).toBe(`fixture-${OWNER}`);
    expect(row._count.items).toBe(0);
  });
});

describe('requireWritablePlaylist', () => {
  it('自分のプレイリストは編集できる', async () => {
    const id = await createPlaylist(OWNER, false);
    await expect(requireWritablePlaylist(db, id, OWNER)).resolves.toMatchObject({ id });
  });

  // 共有されているものは存在が公開済みなので、伏せずに 403 で返す
  it('他人の共有プレイリストは 403 にする', async () => {
    const id = await createPlaylist(OWNER, true);
    await expect(requireWritablePlaylist(db, id, OTHER)).rejects.toMatchObject({ status: 403 });
  });

  it('他人の非共有プレイリストは 404 にする（存在を伏せる）', async () => {
    const id = await createPlaylist(OWNER, false);
    await expect(requireWritablePlaylist(db, id, OTHER)).rejects.toMatchObject({ status: 404 });
  });

  /**
   * 設計の核心。ContentList の requireWritableList は (db, listId, userId, isAdmin) を取り
   * `|| isAdmin` で admin を通すが、プレイリストは通さない。ヘルパが isAdmin 引数自体を
   * 持たないので、呼び出し側が admin を渡す余地もない。
   */
  it('admin でも他人の共有プレイリストは編集できない', async () => {
    const id = await createPlaylist(OWNER, true);
    await expect(requireWritablePlaylist(db, id, ADMIN)).rejects.toMatchObject({ status: 403 });
  });

  it('admin でも他人の非共有プレイリストは編集できない', async () => {
    const id = await createPlaylist(OWNER, false);
    await expect(requireWritablePlaylist(db, id, ADMIN)).rejects.toMatchObject({ status: 404 });
  });

  it('存在しない id は 404 にする', async () => {
    await expect(requireWritablePlaylist(db, 999999, OWNER)).rejects.toThrow(HttpError);
  });
});
