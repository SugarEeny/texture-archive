// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { ensureTestUser, TEST_USER_ID } from '../test/stubAuth';
import { applyMerge } from '../helpers/duplicates/applyMerge';
import { applyFileSource } from '../helpers/duplicates/applyFileSource';

/**
 * ブックマークリストの項目は contentId を持たず、ブックマーク経由で作品をたどる。
 * その前提（ブックマーク削除で消える / 統合・実体の共有で付け替わっても残る）の退行検知。
 * **専用 test271.db**（content を無条件 deleteMany するため）。
 */
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test271.db')}`);
let dataDir: string;

async function makeWork(name: string): Promise<number> {
  const c = await db.content.create({
    data: { title: name, contentTypeId: 'manga', path: `contents/other/${name}` }
  });
  const dir = path.join(dataDir, `contents/other/${name}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'book.cbz'), 'x');
  await db.contentFile.create({
    data: { contentId: c.id, fileIndex: 0, fileName: 'book.cbz', fileSize: BigInt(1), length: 20 }
  });
  return c.id;
}

/** 作品に付けたブックマークをリストへ入れて、そのブックマーク id を返す */
async function bookmarkInList(contentId: number): Promise<number> {
  const list = await db.bookmarkList.create({ data: { userId: TEST_USER_ID, name: 'L' } });
  const b = await db.contentBookmark.create({
    data: { contentId, userId: TEST_USER_ID, fileIndex: 0, positionStart: 3 }
  });
  await db.bookmarkListItem.create({ data: { listId: list.id, bookmarkId: b.id, position: 0 } });
  return b.id;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-bml-integrity-'));
  await ensureTestUser(db);
  await db.bookmarkList.deleteMany();
  await db.viewSession.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
afterAll(async () => {
  await db.bookmarkList.deleteMany();
  await db.$disconnect();
});

describe('ブックマークリストの項目の整合', () => {
  it('ブックマークを消すと項目も cascade で消え、リストは残る', async () => {
    const c = await makeWork('a');
    const bookmarkId = await bookmarkInList(c);
    await db.contentBookmark.delete({ where: { id: bookmarkId } });
    expect(await db.bookmarkListItem.count()).toBe(0);
    expect(await db.bookmarkList.count()).toBe(1);
  });

  it('リストを消してもブックマークは残る', async () => {
    const c = await makeWork('a');
    const bookmarkId = await bookmarkInList(c);
    await db.bookmarkList.deleteMany();
    expect(await db.contentBookmark.count({ where: { id: bookmarkId } })).toBe(1);
  });

  it('重複整理の統合の後も項目が残り、残す側の作品を指す', async () => {
    const keep = await makeWork('k');
    const drop = await makeWork('d');
    const bookmarkId = await bookmarkInList(drop);

    await applyMerge(db, dataDir, { keepId: keep, dropId: drop, adopt: {} });

    const item = await db.bookmarkListItem.findFirst({
      where: { bookmarkId },
      include: { bookmark: { select: { contentId: true } } }
    });
    expect(item?.bookmark.contentId).toBe(keep);
  });

  it('実体の共有（しおりを移す）の後も項目が残り、貸し元の作品を指す', async () => {
    const borrower = await makeWork('b');
    const lender = await makeWork('l');
    const bookmarkId = await bookmarkInList(borrower);

    await applyFileSource(db, dataDir, {
      borrowerId: borrower,
      lenderId: lender,
      progress: 'transfer',
      bookmarks: 'transfer'
    });

    const item = await db.bookmarkListItem.findFirst({
      where: { bookmarkId },
      include: { bookmark: { select: { contentId: true } } }
    });
    expect(item?.bookmark.contentId).toBe(lender);
  });
});
