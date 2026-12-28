// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import sharp from 'sharp';
import { createDb } from '../../helpers/prismaClient';
import { createContentsFinalizeRouter } from './finalize';
import { createContentsBookmarkCarryPreviewRouter } from './bookmarkCarryPreview';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { snapshotBookmarkCarry } from '../../helpers/bookmarkCarry/snapshotBookmarkCarry';
import { computeDHash64 } from '../../helpers/perceptualHash';
import { carryBookmarksAfterReupload } from '../../helpers/bookmarkCarry/carryAfterReupload';

const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test276.db')}`);
const OTHER_USER = 'test-other-fixture';

let dataDir: string;
let app: express.Application;

/**
 * 種ごとに別の模様になる画像。単色や縦縞は dHash が縮退する（全ビット 0）ので、
 * 疑似乱数のブロック模様を使う（同じ種なら同じ絵）
 */
const makeArt = (seed: number): Promise<Buffer> => {
  const size = 64;
  const block = 8;
  const raw = Buffer.alloc(size * size * 3);
  let state = seed * 2654435761;
  const cells: number[] = [];
  for (let i = 0; i < (size / block) ** 2; i++) {
    state = (state * 1103515245 + 12345) % 2147483648;
    cells.push(state % 256);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = cells[Math.floor(y / block) * (size / block) + Math.floor(x / block)];
      raw.set([v, 255 - v, (v * 3) % 256], (y * size + x) * 3);
    }
  }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
};

function writeStaging(contentId: number, files: { name: string; buf: Buffer }[], slot = 0) {
  const slotDir = path.join(dataDir, '.staging', String(contentId), `slot_${slot}`);
  fs.rmSync(slotDir, { recursive: true, force: true });
  fs.mkdirSync(slotDir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(slotDir, f.name), f.buf);
}

async function finalize(contentId: number, type: string) {
  const res = await request(app)
    .post(`/api/contents/${contentId}/finalize`)
    .send({ slots: [{ contentTypeId: type }], contentTypeId: type });
  expect(res.status).toBe(200);
}

/** 編集（keep 経路）で上げ直す。slots をそのまま送り、NDJSON の結果行を返す */
async function finalizeSlots(contentId: number, type: string, slots: object[]) {
  const res = await request(app)
    .post(`/api/contents/${contentId}/finalize`)
    .send({ slots, contentTypeId: type });
  expect(res.status).toBe(200);
  const last = res.text.trim().split('\n').pop() as string;
  const result = JSON.parse(last);
  expect(result.success).toBe(true);
  return result as { variantIds: { slotIndex: number; id: number }[] };
}

const bookmark = (contentId: number, o: Record<string, unknown>) =>
  db.contentBookmark.create({
    data: { contentId, userId: TEST_USER_ID, fileIndex: 0, positionStart: 1, ...o }
  });

beforeEach(async () => {
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER_USER, 'user');
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-test-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));
  app.use('/api', createContentsBookmarkCarryPreviewRouter(db));
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['video', '動画'],
    ['novel', '小説']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(async () => {
  await db.contentBookmark.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('上げ直しでのブックマークの付け替え', () => {
  it('(a) 漫画のページ名を全部変えて同じ絵で上げ直すと、ハッシュで新しいページへ移る', async () => {
    const c = await db.content.create({ data: { title: 'a', contentTypeId: 'manga' } });
    const [h, v] = await Promise.all([makeArt(1), makeArt(2)]);
    writeStaging(c.id, [
      { name: 'p001.png', buf: h },
      { name: 'p002.png', buf: v }
    ]);
    await finalize(c.id, 'manga');
    const bm = await bookmark(c.id, {
      filePath: 'content.cbz',
      fileName: 'p002.png',
      positionStart: 2
    });

    // 並びも入れ替える（v が 1 ページ目）
    writeStaging(c.id, [
      { name: 'a.png', buf: v },
      { name: 'b.png', buf: h }
    ]);
    await finalize(c.id, 'manga');

    const after = await db.contentBookmark.findUnique({ where: { id: bm.id } });
    expect(after).toMatchObject({ fileName: 'a.png', positionStart: 1 });
  });

  it('(b) 同じ名前のページは名前で追従し、消えたページのブックマークは消える', async () => {
    const c = await db.content.create({ data: { title: 'b', contentTypeId: 'manga' } });
    const imgs = await Promise.all([makeArt(1), makeArt(2), makeArt(3)]);
    writeStaging(
      c.id,
      ['p001.png', 'p002.png', 'p003.png'].map((name, i) => ({ name, buf: imgs[i] }))
    );
    await finalize(c.id, 'manga');
    const keep = await bookmark(c.id, {
      filePath: 'content.cbz',
      fileName: 'p003.png',
      positionStart: 3
    });
    const gone = await bookmark(c.id, {
      filePath: 'content.cbz',
      fileName: 'p002.png',
      positionStart: 2
    });
    const other = await bookmark(c.id, {
      userId: OTHER_USER,
      filePath: 'content.cbz',
      fileName: 'p003.png',
      positionStart: 3
    });

    writeStaging(c.id, [
      { name: 'p001.png', buf: imgs[0] },
      { name: 'p003.png', buf: imgs[2] }
    ]);
    await finalize(c.id, 'manga');

    expect((await db.contentBookmark.findUnique({ where: { id: keep.id } }))?.positionStart).toBe(
      2
    );
    expect((await db.contentBookmark.findUnique({ where: { id: other.id } }))?.positionStart).toBe(
      2
    );
    expect(await db.contentBookmark.findUnique({ where: { id: gone.id } })).toBeNull();
  });

  it('(c) 動画にファイルを足して fileIndex がずれても、名前で残る', async () => {
    const c = await db.content.create({ data: { title: 'c', contentTypeId: 'video' } });
    writeStaging(c.id, [{ name: 'video.mp4', buf: Buffer.from('fake-video-data') }]);
    await finalize(c.id, 'video');
    const bm = await bookmark(c.id, { filePath: 'video.mp4', positionStart: 5000 });

    writeStaging(c.id, [
      { name: 'a.mp4', buf: Buffer.from('fake-a') },
      { name: 'video.mp4', buf: Buffer.from('fake-video-data') }
    ]);
    await finalize(c.id, 'video');

    const after = await db.contentBookmark.findUnique({ where: { id: bm.id } });
    expect(after).toMatchObject({ filePath: 'video.mp4', fileIndex: 1, positionStart: 5000 });
  });

  it('(d) 小説が 1 ファイルから別名の 1 ファイルになっても、位置そのままで残る', async () => {
    const c = await db.content.create({ data: { title: 'd', contentTypeId: 'novel' } });
    writeStaging(c.id, [{ name: 'a.txt', buf: Buffer.from('あいうえお') }]);
    await finalize(c.id, 'novel');
    const bm = await bookmark(c.id, { filePath: 'a.txt', positionStart: 120 });

    // 通常経路は古いファイルを消さず残す（上げ直しの既存の挙動）。1 ファイル同士の状況を作るため先に消す
    const saved = await db.content.findUniqueOrThrow({ where: { id: c.id } });
    fs.rmSync(path.join(dataDir, saved.path as string, 'a.txt'));
    writeStaging(c.id, [{ name: 'b.txt', buf: Buffer.from('かきくけこ') }]);
    await finalize(c.id, 'novel');

    const after = await db.contentBookmark.findUnique({ where: { id: bm.id } });
    expect(after).toMatchObject({ filePath: 'b.txt', positionStart: 120 });
  });

  it('(e) 他のユーザーのブックマークも付け替わり、結果の others に数えられる', async () => {
    const c = await db.content.create({ data: { title: 'e', contentTypeId: 'novel' } });
    writeStaging(c.id, [{ name: 'a.txt', buf: Buffer.from('あ') }]);
    await finalize(c.id, 'novel');
    await bookmark(c.id, { filePath: 'a.txt', positionStart: 10 });
    const other = await bookmark(c.id, {
      userId: OTHER_USER,
      filePath: 'a.txt',
      positionStart: 20
    });

    const snapshot = await snapshotBookmarkCarry(db, c.id);
    // 1 ファイル → 別名の 1 ファイル（上げ直しの後の状態を直接作る）
    await db.contentFile.updateMany({ where: { contentId: c.id }, data: { fileName: 'b.txt' } });
    const result = await carryBookmarksAfterReupload({
      db,
      contentId: c.id,
      snapshot,
      target: { kind: 'file' },
      selfUserId: TEST_USER_ID,
      dataDir
    });

    expect(result?.carried.singleFile).toBe(1);
    expect(result?.others.carried).toBe(1);
    expect((await db.contentBookmark.findUnique({ where: { id: other.id } }))?.filePath).toBe(
      'b.txt'
    );
  });

  describe('編集（keep 経路）での付け替え', () => {
    async function setupManga() {
      const c = await db.content.create({ data: { title: 'k', contentTypeId: 'manga' } });
      const imgs = await Promise.all([makeArt(1), makeArt(2), makeArt(3)]);
      writeStaging(
        c.id,
        ['p001.png', 'p002.png', 'p003.png'].map((name, i) => ({ name, buf: imgs[i] }))
      );
      await finalize(c.id, 'manga');
      const mk = (name: string, page: number) =>
        bookmark(c.id, { filePath: 'content.cbz', fileName: name, positionStart: page });
      return { id: c.id, imgs, p2: await mk('p002.png', 2), p3: await mk('p003.png', 3) };
    }
    const keepP1P3 = [
      { fileIndex: 0, entryName: 'p001.png' },
      { fileIndex: 0, entryName: 'p003.png' }
    ];

    it('(f) cbz のページを消して同じ名前で入れ直すと、ブックマークが残る', async () => {
      const m = await setupManga();
      writeStaging(m.id, [{ name: 'p002.png', buf: m.imgs[1] }]);
      await finalizeSlots(m.id, 'manga', [{ contentTypeId: 'manga', keep: keepP1P3 }]);

      const p2 = await db.contentBookmark.findUnique({ where: { id: m.p2.id } });
      expect(p2).toMatchObject({ fileName: 'p002.png', positionStart: 2 });
      const p3 = await db.contentBookmark.findUnique({ where: { id: m.p3.id } });
      expect(p3).toMatchObject({ fileName: 'p003.png', positionStart: 3 });
    });

    it('(g) ページを消して名前違いの同じ絵を入れ直すと、ハッシュで残る', async () => {
      const m = await setupManga();
      writeStaging(m.id, [{ name: 'x.png', buf: m.imgs[1] }]);
      await finalizeSlots(m.id, 'manga', [{ contentTypeId: 'manga', keep: keepP1P3 }]);

      const p2 = await db.contentBookmark.findUnique({ where: { id: m.p2.id } });
      // 並びは p001, p003, x なので x.png は 3 ページ目
      expect(p2).toMatchObject({ fileName: 'x.png', positionStart: 3 });
    });

    it('(h) 小説の本文を消して別名で入れ直すと、1 対 1 で位置そのまま残る', async () => {
      const c = await db.content.create({ data: { title: 'h', contentTypeId: 'novel' } });
      writeStaging(c.id, [{ name: 'a.txt', buf: Buffer.from('あいう') }]);
      await finalize(c.id, 'novel');
      const bm = await bookmark(c.id, { filePath: 'a.txt', positionStart: 120 });

      writeStaging(c.id, [{ name: 'new.txt', buf: Buffer.from('かきく') }]);
      await finalizeSlots(c.id, 'novel', [{ contentTypeId: 'novel', keep: [] }]);

      const after = await db.contentBookmark.findUnique({ where: { id: bm.id } });
      expect(after).toMatchObject({ filePath: 'new.txt', positionStart: 120 });
    });

    it('(i) 既存バリアントでも同様に残る', async () => {
      const c = await db.content.create({ data: { title: 'i', contentTypeId: 'novel' } });
      writeStaging(c.id, [{ name: 'main.txt', buf: Buffer.from('本') }], 0);
      writeStaging(c.id, [{ name: 'v.txt', buf: Buffer.from('差分') }], 1);
      const first = await finalizeSlots(c.id, 'novel', [
        { contentTypeId: 'novel' },
        { contentTypeId: 'novel' }
      ]);
      const variantId = first.variantIds[0].id;
      const bm = await bookmark(variantId, { filePath: 'v.txt', positionStart: 33 });

      writeStaging(c.id, [{ name: 'v2.txt', buf: Buffer.from('差分改') }], 1);
      await finalizeSlots(c.id, 'novel', [
        {},
        { contentTypeId: 'novel', existingContentId: variantId, keep: [] }
      ]);

      const after = await db.contentBookmark.findUnique({ where: { id: bm.id } });
      expect(after).toMatchObject({ filePath: 'v2.txt', positionStart: 33 });
    });
  });

  it('(j) 動画は名前が当たらなくても、フレームの指紋が同じなら新しいファイルへ移る', async () => {
    const c = await db.content.create({
      data: { title: 'j', contentTypeId: 'video', path: 'contents/other/j' }
    });
    const seeds = [1, 2, 3, 4];
    const arts = await Promise.all(seeds.map(makeArt));
    const hashes = await Promise.all(arts.map(computeDHash64));
    await db.contentFile.create({
      data: { contentId: c.id, fileIndex: 0, fileName: 'a.mp4', length: 10000 }
    });
    await db.contentFingerprint.createMany({
      data: hashes.map((hash, i) => ({
        contentId: c.id,
        kind: 'video',
        ordinal: i,
        hash,
        posMs: 1000 + i * 2000,
        fileIndex: 0
      }))
    });
    const bm = await bookmark(c.id, { filePath: 'a.mp4', positionStart: 4200 });
    const snapshot = await snapshotBookmarkCarry(db, c.id);

    // 上げ直し後: a.mp4 は消え、尺の違う c.mp4 と同じ動画の b.mp4 が入った（fileIndex は b=0, c=1）
    await db.contentFile.deleteMany({ where: { contentId: c.id } });
    await db.contentFile.createMany({
      data: [
        { contentId: c.id, fileIndex: 0, fileName: 'b.mp4', length: 10000 },
        { contentId: c.id, fileIndex: 1, fileName: 'c.mp4', length: 3000 }
      ]
    });
    // 位置 → 場面の対応は旧の代表点と同じ。b.mp4 だけが同じ場面を持つ
    const result = await carryBookmarksAfterReupload({
      db,
      contentId: c.id,
      snapshot,
      target: { kind: 'file' },
      selfUserId: TEST_USER_ID,
      dataDir,
      extract: async (p, ms) => arts[Math.min(3, Math.floor(ms / 2000))] ?? makeArt(99)
    });

    expect(result?.carried.hash).toBe(1);
    const after = await db.contentBookmark.findUnique({ where: { id: bm.id } });
    expect(after).toMatchObject({ filePath: 'b.mp4', fileIndex: 0, positionStart: 4200 });
  });

  // 確認モーダル（classifyPreview）は指紋の無い旧ファイルを no_hash とする。結果の理由も合わせる
  it('(k) 動画の旧ファイルに指紋が 1 つも無ければ、消える理由は no_hash', async () => {
    const c = await db.content.create({
      data: { title: 'k', contentTypeId: 'video', path: 'contents/other/k' }
    });
    await db.contentFile.createMany({
      data: [
        { contentId: c.id, fileIndex: 0, fileName: 'a.mp4', length: 10000 },
        { contentId: c.id, fileIndex: 1, fileName: 'd.mp4', length: 8000 }
      ]
    });
    const bm = await bookmark(c.id, { filePath: 'a.mp4', positionStart: 4200 });
    const snapshot = await snapshotBookmarkCarry(db, c.id);

    await db.contentFile.deleteMany({ where: { contentId: c.id } });
    await db.contentFile.create({
      data: { contentId: c.id, fileIndex: 0, fileName: 'b.mp4', length: 10000 }
    });
    const result = await carryBookmarksAfterReupload({
      db,
      contentId: c.id,
      snapshot,
      target: { kind: 'file' },
      selfUserId: TEST_USER_ID,
      dataDir
    });

    expect(result?.deletedItems.map((x) => x.reason)).toEqual(['no_hash']);
    expect(await db.contentBookmark.findUnique({ where: { id: bm.id } })).toBeNull();
  });

  describe('確定前のプレビューとの一致', () => {
    const preview = (id: number, slots: object[]) =>
      request(app).post(`/api/contents/${id}/bookmark-carry-preview`).send({ slots });

    /** 画像 3 枚の漫画に、各ページのブックマークを付ける */
    async function setup() {
      const c = await db.content.create({ data: { title: 'pv', contentTypeId: 'manga' } });
      const imgs = await Promise.all([makeArt(1), makeArt(2), makeArt(3)]);
      writeStaging(
        c.id,
        ['p001.png', 'p002.png', 'p003.png'].map((name, i) => ({ name, buf: imgs[i] }))
      );
      await finalize(c.id, 'manga');
      const mk = (name: string, page: number) =>
        bookmark(c.id, { filePath: 'content.cbz', fileName: name, positionStart: page });
      const [b1, b2, b3] = [
        await mk('p001.png', 1),
        await mk('p002.png', 2),
        await mk('p003.png', 3)
      ];
      return { id: c.id, imgs, b1, b2, b3 };
    }
    const exists = async (id: number) =>
      (await db.contentBookmark.findUnique({ where: { id } })) !== null;

    it('通常経路: keep とされた行は残り、delete とされた行は消える', async () => {
      const m = await setup();
      const pv = await preview(m.id, [
        { contentId: m.id, keep: null, newFiles: [{ name: 'p003.png' }] }
      ]);
      const deleted = pv.body.items.filter((i: { outcome: string }) => i.outcome === 'delete');
      expect(pv.body.counts).toEqual({ keep: 1, match: 0, delete: 2 });

      writeStaging(m.id, [{ name: 'p003.png', buf: m.imgs[2] }]);
      await finalize(m.id, 'manga');

      expect(await exists(m.b3.id)).toBe(true);
      for (const item of deleted) expect(await exists(item.bookmarkId)).toBe(false);
      expect(deleted.map((i: { bookmarkId: number }) => i.bookmarkId).sort()).toEqual(
        [m.b1.id, m.b2.id].sort()
      );
    });

    it('編集（keep 経路）: keep とされた行は残り、delete とされた行は消える', async () => {
      const m = await setup();
      const keep = [
        { fileIndex: 0, entryName: 'p001.png' },
        { fileIndex: 0, entryName: 'p003.png' }
      ];
      const pv = await preview(m.id, [{ contentId: m.id, keep, newFiles: [] }]);
      expect(pv.body.counts).toEqual({ keep: 2, match: 0, delete: 1 });
      expect(pv.body.items.map((i: { bookmarkId: number }) => i.bookmarkId)).toEqual([m.b2.id]);

      writeStaging(m.id, []);
      await finalizeSlots(m.id, 'manga', [{ contentTypeId: 'manga', keep }]);

      expect(await exists(m.b1.id)).toBe(true);
      expect(await exists(m.b3.id)).toBe(true);
      expect(await exists(m.b2.id)).toBe(false);
    });
  });
});
