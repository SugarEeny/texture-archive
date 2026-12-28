// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../test/createTestApp';
import { ensureTestUser } from '../test/stubAuth';
import { HttpError } from './HttpError';
import {
  parseBookmarkListIdParam,
  requireReadableBookmarkList,
  requireWritableBookmarkList
} from './bookmarkListAccess';

/**
 * ブックマークリストの認可。**専用 test272.db**。
 * 最重要の回帰は「admin でも他人のリストは書けない」と「他人の非共有は読めない（404）」。
 */
const db = createTestDb('test272.db');

const OWNER = 'bml-access-owner';
const OTHER = 'bml-access-other';
const ADMIN = 'bml-access-admin';

async function createList(userId: string, isShared = false) {
  const row = await db.bookmarkList.create({ data: { userId, name: 'テスト', isShared } });
  return row.id;
}

beforeAll(async () => {
  await ensureTestUser(db, OWNER, 'user');
  await ensureTestUser(db, OTHER, 'user');
  await ensureTestUser(db, ADMIN, 'admin');
});
const cleanup = () =>
  db.bookmarkList.deleteMany({ where: { userId: { in: [OWNER, OTHER, ADMIN] } } });
beforeEach(cleanup);
afterEach(cleanup);

describe('parseBookmarkListIdParam', () => {
  it('正の整数の文字列を数値にする', () => {
    expect(parseBookmarkListIdParam('12')).toBe(12);
  });

  it.each([
    ['配列', ['1']],
    ['空文字', ''],
    ['未指定', undefined],
    ['0', '0'],
    ['負数', '-1'],
    ['小数', '1.5'],
    ['数値でない', 'order']
  ])('%s は 400 にする', (_label, raw) => {
    expect(() => parseBookmarkListIdParam(raw)).toThrow(HttpError);
  });
});

describe('requireReadableBookmarkList', () => {
  it('自分のリストは読める', async () => {
    const id = await createList(OWNER);
    expect((await requireReadableBookmarkList(db, id, OWNER)).id).toBe(id);
  });

  it('他人の共有リストは読める', async () => {
    const id = await createList(OWNER, true);
    expect((await requireReadableBookmarkList(db, id, OTHER)).id).toBe(id);
  });

  it('他人の非共有リストは 404（admin でも同じ）', async () => {
    const id = await createList(OWNER);
    for (const viewer of [OTHER, ADMIN]) {
      await expect(requireReadableBookmarkList(db, id, viewer)).rejects.toMatchObject({
        status: 404
      });
    }
  });

  it('存在しない id は 404', async () => {
    await expect(requireReadableBookmarkList(db, 999999, OWNER)).rejects.toMatchObject({
      status: 404
    });
  });
});

describe('requireWritableBookmarkList', () => {
  it('所有者は書ける', async () => {
    const id = await createList(OWNER);
    expect((await requireWritableBookmarkList(db, id, OWNER)).userId).toBe(OWNER);
  });

  it('他人のリストは 404', async () => {
    const id = await createList(OWNER);
    await expect(requireWritableBookmarkList(db, id, OTHER)).rejects.toMatchObject({
      status: 404
    });
  });

  it('admin でも他人のリストは書けない（404）', async () => {
    const id = await createList(OWNER);
    await expect(requireWritableBookmarkList(db, id, ADMIN)).rejects.toMatchObject({
      status: 404
    });
  });

  it('他人の共有リストは 403（admin でも同じ）', async () => {
    const id = await createList(OWNER, true);
    for (const viewer of [OTHER, ADMIN]) {
      await expect(requireWritableBookmarkList(db, id, viewer)).rejects.toMatchObject({
        status: 403
      });
    }
  });

  it('存在しない id は 404', async () => {
    await expect(requireWritableBookmarkList(db, 999999, OWNER)).rejects.toMatchObject({
      status: 404
    });
  });
});
