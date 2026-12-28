// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createDb } from '../prismaClient';
import { archiveImagesToCbz } from '../storage/cbzArchiver';
import { computeDHashPair } from '../perceptualHash';
import {
  computeAndPersistDiffGroups,
  computeFamilyDiffGroups,
  type ComputeDiffGroupsResult
} from './computeDiffGroups';
import { DIFF_GROUP_VERSION, DIFF_MAX_PAGES, DIFF_WORK_SIZE } from './diffGroupConstants';
import { readDiffGroupRows } from './persistDiffGroups';
import { resolveFamily, type DiffFamily } from './resolveFamily';
import type { FamilyPage } from './types';

// content / imageMeta / contentFile / contentDiffGroupMember を無条件 deleteMany するため専用 numbered DB（test165）
const testDbPath = path.resolve(__dirname, '../../../prisma/test165.db');
const db = createDb(`file:${testDbPath}`);

// 縮退しない pHash64（既存テストで実測確認済みの値を流用）
const HASH_A_64 = '4f4f4e4d4decbcb4'; // popcount 36/64
const HASH_B_64 = '3232921212135b1b'; // popcount 25/64
const HASH_NEAR = '0f'.repeat(32); // pHash256（距離 0 グループ X）
const HASH_FAR = 'f0'.repeat(32); // pHash256（HASH_NEAR との距離 256、候補にならない）

let dataDir: string;

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-computediffgroups-'));
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'cg' },
    create: { id: 'cg', name: 'CG集' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

afterAll(async () => {
  await db.$disconnect();
});

async function makeContent(
  opts: { contentTypeId?: string; parentContentId?: number; path?: string } = {}
): Promise<number> {
  const c = await db.content.create({
    data: {
      title: 'c',
      contentTypeId: opts.contentTypeId ?? 'cg',
      parentContentId: opts.parentContentId,
      path: opts.path ?? null
    }
  });
  return c.id;
}

async function addContentFile(
  contentId: number,
  fileIndex: number,
  fileName: string
): Promise<void> {
  await db.contentFile.create({ data: { contentId, fileIndex, fileName } });
}

async function addImageMeta(
  contentId: number,
  entryIndex: number | null,
  opts: { fileIndex?: number; pHash64: string; pHash256: string; width?: number; height?: number }
): Promise<void> {
  await db.imageMeta.create({
    data: {
      contentId,
      fileIndex: opts.fileIndex ?? 0,
      entryIndex,
      pHash64: opts.pHash64,
      pHash256: opts.pHash256,
      width: opts.width,
      height: opts.height
    }
  });
}

async function makeFamilyWithFile(): Promise<{
  rootId: number;
  childId: number;
  family: DiffFamily;
}> {
  const rootId = await makeContent({ path: `contents/other/root-${Math.random()}` });
  const childId = await makeContent({
    parentContentId: rootId,
    path: `contents/other/child-${Math.random()}`
  });
  await addContentFile(rootId, 0, 'content.cbz');
  await addContentFile(childId, 0, 'content.cbz');
  const family = await resolveFamily(db, rootId);
  return { rootId, childId, family: family! };
}

const rawSolid = (v: number): Uint8Array => new Uint8Array(DIFF_WORK_SIZE * DIFF_WORK_SIZE).fill(v);

describe('computeFamilyDiffGroups', () => {
  // pdfimages 経由で ImageMeta にハッシュは入るが、ページ画像を readCbzPage では読めない。
  // 候補にしても比較できないまま warn が並ぶだけなので、メンバー単位で前段から外す
  it('PDF-backed のメンバーのページは候補にせずデコードもしない', async () => {
    const rootId = await makeContent({ contentTypeId: 'manga', path: 'contents/pdf/1' });
    await addContentFile(rootId, 0, 'book.pdf');
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    await addImageMeta(rootId, 1, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    const family = (await resolveFamily(db, rootId)) as DiffFamily;
    const decodePage = vi.fn();
    const result = await computeFamilyDiffGroups(db, dataDir, family, { decodePage });
    expect(result.pageCount).toBe(2);
    expect(result.candidatePairs).toBe(0);
    expect(result.groups).toEqual([]);
    expect(decodePage).not.toHaveBeenCalled();
  });

  it('候補ゼロ（ハッシュが遠い）→ decodePage 0 回・groups []', async () => {
    const { rootId, childId, family } = await makeFamilyWithFile();
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    await addImageMeta(childId, 0, { pHash64: HASH_B_64, pHash256: HASH_FAR });

    const decodePage = vi.fn();
    const result = await computeFamilyDiffGroups(db, dataDir, family, { decodePage });

    expect(decodePage).not.toHaveBeenCalled();
    expect(result.groups).toEqual([]);
    expect(result.candidatePairs).toBe(0);
    expect(result.decodedPages).toBe(0);
  });

  it('本体 1 ページ + 子 1 ページが同じ絵（同一ハッシュ・同一 raw）→ 1 グループ 2 ページ（家族をまたぐ）', async () => {
    const { rootId, childId, family } = await makeFamilyWithFile();
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    await addImageMeta(childId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });

    const decodePage = vi.fn(async () => rawSolid(120));
    const result = await computeFamilyDiffGroups(db, dataDir, family, { decodePage });

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].pages).toHaveLength(2);
    expect(result.groups[0].pages.map((p) => p.contentId).sort((a, b) => a - b)).toEqual(
      [rootId, childId].sort((a, b) => a - b)
    );
    expect(result.decodedPages).toBe(2);
    expect(result.comparedPairs).toBe(1);
  });

  it('候補だが後段で落ちる（raw が全面で違う）→ 0 グループ', async () => {
    const { rootId, childId, family } = await makeFamilyWithFile();
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    await addImageMeta(childId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });

    const decodePage = vi.fn(async (page: FamilyPage) =>
      rawSolid(page.contentId === rootId ? 0 : 255)
    );
    const result = await computeFamilyDiffGroups(db, dataDir, family, { decodePage });

    expect(result.groups).toEqual([]);
    expect(result.comparedPairs).toBe(1);
  });

  it('3 ページが相互に候補で全部同一 → 1 グループ 3 ページ、comparedPairs は 2（union-find の早期スキップ）、decodedPages は 3', async () => {
    const { rootId, childId, family } = await makeFamilyWithFile();
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR }); // 添字0
    await addImageMeta(rootId, 1, { pHash64: HASH_A_64, pHash256: HASH_NEAR }); // 添字1
    await addImageMeta(childId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR }); // 添字2

    const decodePage = vi.fn(async () => rawSolid(50));
    const result = await computeFamilyDiffGroups(db, dataDir, family, { decodePage });

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].pages).toHaveLength(3);
    expect(result.decodedPages).toBe(3);
    expect(result.comparedPairs).toBe(2);
  });

  it('デコードが 1 枚失敗（decodePage が reject）→ そのページを含むペアは比較されず、他は動く', async () => {
    const { rootId, childId, family } = await makeFamilyWithFile();
    // グループ X（互いに候補・root entryIndex 0/1）: entryIndex 1 のデコードが失敗する
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    await addImageMeta(rootId, 1, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    // グループ Y（互いに候補・root entryIndex 2 と child entryIndex 0）: 両方成功する
    await addImageMeta(rootId, 2, { pHash64: HASH_B_64, pHash256: HASH_FAR });
    await addImageMeta(childId, 0, { pHash64: HASH_B_64, pHash256: HASH_FAR });

    const decodePage = vi.fn(async (page: FamilyPage) => {
      if (page.contentId === rootId && page.entryIndex === 1) throw new Error('decode boom');
      return rawSolid(77);
    });

    const result = await computeFamilyDiffGroups(db, dataDir, family, { decodePage });

    // グループ Y だけが差分グループとして残る
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].pages.map((p) => p.contentId).sort((a, b) => a - b)).toEqual(
      [rootId, childId].sort((a, b) => a - b)
    );
    // root entryIndex 0 / entryIndex 2、child entryIndex 0 の 3 枚が成功（entryIndex 1 は失敗）
    expect(result.decodedPages).toBe(3);
    // X ペアは raw が欠けて比較不能、Y ペアだけ実比較される
    expect(result.comparedPairs).toBe(1);
  });

  it('DIFF_MAX_PAGES 超（1501 ページ）→ truncated: true・groups []・decodePage 0 回', async () => {
    const rootId = await makeContent({ path: 'contents/other/big' });
    await addContentFile(rootId, 0, 'content.cbz');
    await db.imageMeta.createMany({
      data: Array.from({ length: DIFF_MAX_PAGES + 1 }, (_, i) => ({
        contentId: rootId,
        fileIndex: 0,
        entryIndex: i,
        pHash64: HASH_A_64,
        pHash256: HASH_NEAR
      }))
    });

    const family = await resolveFamily(db, rootId);
    const decodePage = vi.fn();
    const result = await computeFamilyDiffGroups(db, dataDir, family!, { decodePage });

    expect(result.truncated).toBe(true);
    expect(result.groups).toEqual([]);
    expect(result.pageCount).toBe(DIFF_MAX_PAGES + 1);
    expect(decodePage).not.toHaveBeenCalled();
  });
});

describe('computeAndPersistDiffGroups', () => {
  it('家族の member 行が書かれ、本体の diffGroupVersion が立つ', async () => {
    const { rootId, childId } = await makeFamilyWithFile();
    await addImageMeta(rootId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });
    await addImageMeta(childId, 0, { pHash64: HASH_A_64, pHash256: HASH_NEAR });

    const decodePage = vi.fn(async () => rawSolid(90));
    const result = (await computeAndPersistDiffGroups(db, dataDir, rootId, {
      decodePage
    })) as ComputeDiffGroupsResult;

    expect(result.groups).toHaveLength(1);

    const rows = await readDiffGroupRows(db, rootId);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.contentId).sort((a, b) => a - b)).toEqual(
      [rootId, childId].sort((a, b) => a - b)
    );

    const root = await db.content.findUniqueOrThrow({ where: { id: rootId } });
    expect(root.diffGroupVersion).toBe(DIFF_GROUP_VERSION);
    expect(root.diffGroupedAt).not.toBeNull();
  });

  it('存在しない id は null（何も保存しない）', async () => {
    expect(await computeAndPersistDiffGroups(db, dataDir, 999999)).toBeNull();
  });
});

// -----------------------------------------------------------------------------
// 実画像での結合テスト（既定デコーダ = 実際の sharp デコード + readCbzPage/fs.readFile）
// -----------------------------------------------------------------------------

const W = 256;
const H = 256;

/** 疑似写真: 位置に応じて輝度が変わるグラデーション（一様面を避けて dHash を縮退させない） */
function makeBaseRaw(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const v = (x * 3 + y * 7 + ((x * y) % 37)) % 256;
      buf[idx] = v;
      buf[idx + 1] = (v * 2 + 40) % 256;
      buf[idx + 2] = (v * 5 + 80) % 256;
    }
  }
  return buf;
}

/** base に小さな矩形の塗り足しをした「差分ページ」を作る */
function withRect(
  base: Buffer,
  width: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  color: [number, number, number]
): Buffer {
  const out = Buffer.from(base);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const idx = (y * width + x) * 3;
      out[idx] = color[0];
      out[idx + 1] = color[1];
      out[idx + 2] = color[2];
    }
  }
  return out;
}

async function toJpeg(raw: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 92 })
    .toBuffer();
}

describe('実画像での結合テスト（これが「実画像で動く」ことの固定）', () => {
  it('cbz（manga/cg）: 本体と子バリアントの差分ページが 1 グループにまとまる', async () => {
    const rootId = await makeContent({ path: 'contents/other/rootimg' });
    const childId = await makeContent({ parentContentId: rootId, path: 'contents/other/childimg' });
    const rootDir = path.join(dataDir, 'contents/other/rootimg');
    const childDir = path.join(dataDir, 'contents/other/childimg');
    fs.mkdirSync(rootDir, { recursive: true });
    fs.mkdirSync(childDir, { recursive: true });

    const baseRaw = makeBaseRaw(W, H);
    const modRaw = withRect(baseRaw, W, 90, 90, 50, 50, [10, 200, 30]);
    const baseJpeg = await toJpeg(baseRaw, W, H);
    const modJpeg = await toJpeg(modRaw, W, H);

    const tmpBase = path.join(dataDir, 'base.jpg');
    const tmpMod = path.join(dataDir, 'mod.jpg');
    fs.writeFileSync(tmpBase, baseJpeg);
    fs.writeFileSync(tmpMod, modJpeg);
    await archiveImagesToCbz(rootDir, [{ path: tmpBase, originalName: '1.jpg' }], 'content.cbz');
    await archiveImagesToCbz(childDir, [{ path: tmpMod, originalName: '1.jpg' }], 'content.cbz');

    await addContentFile(rootId, 0, 'content.cbz');
    await addContentFile(childId, 0, 'content.cbz');

    const rootHash = await computeDHashPair(baseJpeg);
    const childHash = await computeDHashPair(modJpeg);
    await addImageMeta(rootId, 0, { pHash64: rootHash.hash64, pHash256: rootHash.hash256 });
    await addImageMeta(childId, 0, { pHash64: childHash.hash64, pHash256: childHash.hash256 });

    const family = await resolveFamily(db, rootId);
    const result = await computeFamilyDiffGroups(db, dataDir, family!);

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].pages).toHaveLength(2);
    expect(result.groups[0].pages.map((p) => p.contentId).sort((a, b) => a - b)).toEqual(
      [rootId, childId].sort((a, b) => a - b)
    );
  });

  it('image 種別（loose file、entryIndex null）でも同じことが起きる', async () => {
    const rootId = await makeContent({ contentTypeId: 'image', path: 'contents/other/rootloose' });
    const rootDir = path.join(dataDir, 'contents/other/rootloose');
    fs.mkdirSync(rootDir, { recursive: true });

    const baseRaw = makeBaseRaw(W, H);
    const modRaw = withRect(baseRaw, W, 90, 90, 50, 50, [10, 200, 30]);
    const baseJpeg = await toJpeg(baseRaw, W, H);
    const modJpeg = await toJpeg(modRaw, W, H);
    fs.writeFileSync(path.join(rootDir, 'page1.jpg'), baseJpeg);
    fs.writeFileSync(path.join(rootDir, 'page2.jpg'), modJpeg);

    await addContentFile(rootId, 0, 'page1.jpg');
    await addContentFile(rootId, 1, 'page2.jpg');

    const hash0 = await computeDHashPair(baseJpeg);
    const hash1 = await computeDHashPair(modJpeg);
    await addImageMeta(rootId, null, {
      fileIndex: 0,
      pHash64: hash0.hash64,
      pHash256: hash0.hash256
    });
    await addImageMeta(rootId, null, {
      fileIndex: 1,
      pHash64: hash1.hash64,
      pHash256: hash1.hash256
    });

    const family = await resolveFamily(db, rootId);
    const result = await computeFamilyDiffGroups(db, dataDir, family!);

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].pages).toHaveLength(2);
  });
});
