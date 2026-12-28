// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../prismaClient';
import { ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { applyFileSource } from './applyFileSource';
import { previewFileSource } from './previewFileSource';

const testDbPath = path.resolve(__dirname, '../../../prisma/test111.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;

/** 実体つきの作品を作る。path 配下に payload と .meta/thumbnail.webp を置く */
async function makeWork(name: string, bytes: number, opts: { withFiles?: boolean } = {}) {
  const c = await db.content.create({
    data: { title: name, contentTypeId: 'manga', path: `contents/other/${name}` }
  });
  const dir = path.join(dataDir, `contents/other/${name}`);
  fs.mkdirSync(path.join(dir, '.meta'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.meta', 'thumbnail.webp'), 'thumb');
  fs.writeFileSync(path.join(dir, 'book.cbz'), 'x'.repeat(10));
  if (opts.withFiles !== false) {
    await db.contentFile.create({
      data: {
        contentId: c.id,
        fileIndex: 0,
        fileName: 'book.cbz',
        fileSize: BigInt(bytes),
        length: 20
      }
    });
    await db.imageMeta.create({
      data: {
        contentId: c.id,
        fileIndex: 0,
        entryIndex: 0,
        pHash64: '1234567890abcdef',
        pHash256: 'a'.repeat(64)
      }
    });
    await db.contentFingerprint.create({
      data: { contentId: c.id, kind: 'image', ordinal: 0, hash: '1234567890abcdef' }
    });
  }
  return c.id;
}

const payloadPath = (name: string): string =>
  path.join(dataDir, `contents/other/${name}`, 'book.cbz');
const thumbPath = (name: string): string =>
  path.join(dataDir, `contents/other/${name}`, '.meta', 'thumbnail.webp');

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-filesource-'));
  await ensureTestUser(db);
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
  await db.$disconnect();
});

const TRANSFER = { progress: 'transfer', bookmarks: 'transfer' } as const;

describe('previewFileSource', () => {
  it('削減量と移送されるものの件数を返す', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentProgress.create({
      data: { contentId: borrower, userId: TEST_USER_ID, fileIndex: 0, position: 5 }
    });
    await db.contentBookmark.create({
      data: { contentId: borrower, userId: TEST_USER_ID, fileIndex: 0, positionStart: 3 }
    });
    await db.contentAnnotation.create({
      data: { contentId: borrower, fileIndex: 0, entryIndex: 0, score: 5 }
    });

    const p = await previewFileSource(db, { borrowerId: borrower, lenderId: lender });
    expect(p.ok).toBe(true);
    expect(p.freedBytes).toBe(5000);
    expect(p.fileCount).toBe(1);
    expect(p.progressCount).toBe(1);
    expect(p.bookmarkCount).toBe(1);
    expect(p.annotationCount).toBe(1);
  });

  it('通らない組み合わせは理由を返す', async () => {
    const a = await makeWork('a', 100);
    const p = await previewFileSource(db, { borrowerId: a, lenderId: a });
    expect(p.ok).toBe(false);
    expect(p.reason).toBe('same-content');
    expect(p.message).toBeTruthy();
  });
});

describe('applyFileSource', () => {
  it('借り手の実体を消して貸し元を参照させる', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);

    const r = await applyFileSource(db, dataDir, {
      borrowerId: borrower,
      lenderId: lender,
      ...TRANSFER
    });
    expect(r.freedBytes).toBe(5000);

    const after = await db.content.findUnique({ where: { id: borrower } });
    expect(after!.fileSourceContentId).toBe(lender);
    expect(await db.contentFile.count({ where: { contentId: borrower } })).toBe(0);
    expect(await db.imageMeta.count({ where: { contentId: borrower } })).toBe(0);
    expect(await db.contentFingerprint.count({ where: { contentId: borrower } })).toBe(0);
  });

  it('実ファイルは消すがサムネイルは残す', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await applyFileSource(db, dataDir, { borrowerId: borrower, lenderId: lender, ...TRANSFER });
    expect(fs.existsSync(payloadPath('b'))).toBe(false);
    expect(fs.existsSync(thumbPath('b'))).toBe(true);
  });

  it('貸し元には一切手を触れない', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await applyFileSource(db, dataDir, { borrowerId: borrower, lenderId: lender, ...TRANSFER });
    expect(await db.contentFile.count({ where: { contentId: lender } })).toBe(1);
    expect(fs.existsSync(payloadPath('l'))).toBe(true);
    const l = await db.content.findUnique({ where: { id: lender } });
    expect(l!.fileSourceContentId).toBeNull();
  });

  it('進捗としおりを貸し元へ移す', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentProgress.create({
      data: { contentId: borrower, userId: TEST_USER_ID, fileIndex: 0, position: 7 }
    });
    await db.contentBookmark.create({
      data: { contentId: borrower, userId: TEST_USER_ID, fileIndex: 0, positionStart: 3 }
    });

    const r = await applyFileSource(db, dataDir, {
      borrowerId: borrower,
      lenderId: lender,
      ...TRANSFER
    });
    expect(r.transferredProgress).toBe(1);
    expect(r.transferredBookmarks).toBe(1);
    expect(await db.contentProgress.count({ where: { contentId: lender } })).toBe(1);
    expect(await db.contentBookmark.count({ where: { contentId: lender } })).toBe(1);
  });

  it('破棄を選べば移さない', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentProgress.create({
      data: { contentId: borrower, userId: TEST_USER_ID, fileIndex: 0, position: 7 }
    });
    await applyFileSource(db, dataDir, {
      borrowerId: borrower,
      lenderId: lender,
      progress: 'discard',
      bookmarks: 'discard'
    });
    expect(await db.contentProgress.count({ where: { contentId: lender } })).toBe(0);
    expect(await db.contentProgress.count({ where: { contentId: borrower } })).toBe(0);
  });

  it('進捗が衝突したら読み進んでいる方を残す', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentProgress.create({
      data: { contentId: borrower, userId: TEST_USER_ID, fileIndex: 0, position: 50 }
    });
    await db.contentProgress.create({
      data: { contentId: lender, userId: TEST_USER_ID, fileIndex: 0, position: 10 }
    });

    await applyFileSource(db, dataDir, { borrowerId: borrower, lenderId: lender, ...TRANSFER });
    const rows = await db.contentProgress.findMany({ where: { contentId: lender } });
    expect(rows).toHaveLength(1);
    expect(rows[0].position).toBe(50);
  });

  it('どちらかが読み終わっていればその情報を残す', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentProgress.create({
      data: {
        contentId: borrower,
        userId: TEST_USER_ID,
        fileIndex: 0,
        position: 3,
        isFinished: true
      }
    });
    await db.contentProgress.create({
      data: {
        contentId: lender,
        userId: TEST_USER_ID,
        fileIndex: 0,
        position: 99,
        isFinished: false
      }
    });

    await applyFileSource(db, dataDir, { borrowerId: borrower, lenderId: lender, ...TRANSFER });
    const rows = await db.contentProgress.findMany({ where: { contentId: lender } });
    expect(rows).toHaveLength(1);
    expect(rows[0].position).toBe(99); // 進んでいる方
    expect(rows[0].isFinished).toBe(true); // 読了は失わない
  });

  it('注釈は消す（指す先のページが無くなるため）', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentAnnotation.create({
      data: { contentId: borrower, fileIndex: 0, entryIndex: 0, score: 5 }
    });
    const r = await applyFileSource(db, dataDir, {
      borrowerId: borrower,
      lenderId: lender,
      ...TRANSFER
    });
    expect(r.removedAnnotations).toBe(1);
    expect(await db.contentAnnotation.count({ where: { contentId: borrower } })).toBe(0);
  });

  it('借り手のページ属性を消す（指す先のページが無くなるため）', async () => {
    const borrower = await makeWork('b', 5000);
    const lender = await makeWork('l', 8000);
    await db.contentPageAttribute.create({
      data: { contentId: borrower, fileIndex: 0, entryIndex: 0, type: 'FrontCover' }
    });
    await applyFileSource(db, dataDir, { borrowerId: borrower, lenderId: lender, ...TRANSFER });
    expect(await db.contentPageAttribute.count({ where: { contentId: borrower } })).toBe(0);
  });

  it('通らない組み合わせは何も変えずに投げる', async () => {
    const a = await makeWork('a', 100);
    await expect(
      applyFileSource(db, dataDir, { borrowerId: a, lenderId: a, ...TRANSFER })
    ).rejects.toMatchObject({ status: 409 });
    expect(fs.existsSync(payloadPath('a'))).toBe(true);
  });

  it('貸し借りの連鎖は作らせない', async () => {
    const a = await makeWork('a', 100);
    const b = await makeWork('b', 100);
    const c = await makeWork('c', 100);
    await applyFileSource(db, dataDir, { borrowerId: a, lenderId: b, ...TRANSFER });
    // b は既に a に貸している → b を借り手にはできない
    await expect(
      applyFileSource(db, dataDir, { borrowerId: b, lenderId: c, ...TRANSFER })
    ).rejects.toMatchObject({ status: 409 });
  });
});
