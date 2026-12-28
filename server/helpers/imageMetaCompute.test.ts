// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDb } from './prismaClient';
import path from 'path';
import sharp from 'sharp';
import { persistImageMetas, ImageMetaSource } from './imageMetaCompute';
import { makeBmp24 } from '../test/fixtures/bmpFixtures';

// content / imageMeta を無条件 deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test2.db');
const db = createDb(`file:${testDbPath}`);

const solidImage = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

const wideImage = (): Promise<Buffer> =>
  sharp({ create: { width: 128, height: 64, channels: 3, background: { r: 200, g: 100, b: 50 } } })
    .png()
    .toBuffer();

let testContentId: number;

beforeEach(async () => {
  await db.imageMeta.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const content = await db.content.create({
    data: { title: 'テストコンテンツ', contentTypeId: 'manga' }
  });
  testContentId = content.id;
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.content.deleteMany();
});

describe('persistImageMetas', () => {
  it('sources が空配列 → ImageMeta 0 件', async () => {
    await persistImageMetas(db, testContentId, []);
    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(0);
  });

  it('BMP（sharp は読めない）→ PNG にしてから計算し、pHash と寸法を保存する', async () => {
    const sources: ImageMetaSource[] = [{ fileIndex: 0, entryIndex: 0, buffer: makeBmp24(40, 20) }];

    await persistImageMetas(db, testContentId, sources);

    const metas = await db.imageMeta.findMany({ where: { contentId: testContentId } });
    expect(metas).toHaveLength(1);
    expect(metas[0].pHash64).toMatch(/^[0-9a-f]{16}$/);
    expect(metas[0].pHash256).toMatch(/^[0-9a-f]{64}$/);
    expect(metas[0].width).toBe(40);
    expect(metas[0].height).toBe(20);
  });

  it('単一画像（entryIndex=null）→ ImageMeta 1 件保存 + pHash/width/height 入り', async () => {
    const buf = await solidImage(100, 150, 200);
    const sources: ImageMetaSource[] = [{ fileIndex: 0, entryIndex: null, buffer: buf }];

    await persistImageMetas(db, testContentId, sources);

    const metas = await db.imageMeta.findMany({ where: { contentId: testContentId } });
    expect(metas).toHaveLength(1);
    expect(metas[0].fileIndex).toBe(0);
    expect(metas[0].entryIndex).toBeNull();
    expect(metas[0].pHash64).toMatch(/^[0-9a-f]{16}$/);
    expect(metas[0].pHash256).toMatch(/^[0-9a-f]{64}$/);
    expect(metas[0].width).toBe(64);
    expect(metas[0].height).toBe(64);
  });

  it('横長画像 (128x64) → width=128, height=64 が保存される', async () => {
    const buf = await wideImage();
    const sources: ImageMetaSource[] = [{ fileIndex: 0, entryIndex: 0, buffer: buf }];

    await persistImageMetas(db, testContentId, sources);

    const metas = await db.imageMeta.findMany({ where: { contentId: testContentId } });
    expect(metas).toHaveLength(1);
    expect(metas[0].width).toBe(128);
    expect(metas[0].height).toBe(64);
  });

  it('3 画像（entryIndex=0,1,2）→ ImageMeta 3 件、entryIndex 連番', async () => {
    const buffers = await Promise.all([
      solidImage(255, 0, 0),
      solidImage(0, 255, 0),
      solidImage(0, 0, 255)
    ]);
    const sources: ImageMetaSource[] = buffers.map((buffer, idx) => ({
      fileIndex: 0,
      entryIndex: idx,
      buffer
    }));

    await persistImageMetas(db, testContentId, sources);

    const metas = await db.imageMeta.findMany({
      where: { contentId: testContentId },
      orderBy: { entryIndex: 'asc' }
    });
    expect(metas).toHaveLength(3);
    expect(metas[0].entryIndex).toBe(0);
    expect(metas[1].entryIndex).toBe(1);
    expect(metas[2].entryIndex).toBe(2);
  });

  it('壊れた Buffer 1 件混在 → 残り 2 件のみ保存', async () => {
    const good1 = await solidImage(200, 100, 50);
    const bad = Buffer.from('not-an-image');
    const good2 = await solidImage(50, 200, 100);
    const sources: ImageMetaSource[] = [
      { fileIndex: 0, entryIndex: 0, buffer: good1 },
      { fileIndex: 0, entryIndex: 1, buffer: bad },
      { fileIndex: 0, entryIndex: 2, buffer: good2 }
    ];

    await persistImageMetas(db, testContentId, sources);

    const metas = await db.imageMeta.findMany({ where: { contentId: testContentId } });
    expect(metas).toHaveLength(2);
    const entryIndexes = metas.map((h) => h.entryIndex).sort();
    expect(entryIndexes).toEqual([0, 2]);
  });

  it('全件壊れた Buffer → ImageMeta 0 件', async () => {
    const sources: ImageMetaSource[] = [
      { fileIndex: 0, entryIndex: 0, buffer: Buffer.from('bad1') },
      { fileIndex: 0, entryIndex: 1, buffer: Buffer.from('bad2') }
    ];

    await persistImageMetas(db, testContentId, sources);

    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(0);
  });

  it('同一 (contentId,fileIndex,entryIndex) 既存 → throw せずログのみ', async () => {
    const buf = await solidImage(100, 100, 100);
    const sources: ImageMetaSource[] = [{ fileIndex: 0, entryIndex: 0, buffer: buf }];

    await persistImageMetas(db, testContentId, sources);
    await expect(persistImageMetas(db, testContentId, sources)).resolves.toBeUndefined();

    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(1);
  });

  it('tree 未初期化で persistImageMetas → 例外なし、ImageMeta は保存される', async () => {
    const buf = await solidImage(128, 64, 32);
    const sources: ImageMetaSource[] = [{ fileIndex: 0, entryIndex: null, buffer: buf }];

    await expect(persistImageMetas(db, testContentId, sources)).resolves.toBeUndefined();

    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(1);
  });

  it('width/height を明示指定した source → DB の width/height は指定値を使い pHash は非空', async () => {
    // PDF ページ: pdfimages のネイティブ寸法（例: 1000x1500）を渡し、
    // レンダリングは小さいサイズ（64x64）でも width/height がネイティブ値で保存されることを確認
    const buf = await solidImage(100, 100, 100); // 64x64 の画像
    const sources: ImageMetaSource[] = [
      { fileIndex: 0, entryIndex: 0, buffer: buf, width: 1000, height: 1500 }
    ];

    await persistImageMetas(db, testContentId, sources);

    const metas = await db.imageMeta.findMany({ where: { contentId: testContentId } });
    expect(metas).toHaveLength(1);
    // ネイティブ寸法が保存される（buf の実寸 64 ではない）
    expect(metas[0].width).toBe(1000);
    expect(metas[0].height).toBe(1500);
    // pHash は buf から計算されるため非空
    expect(metas[0].pHash64).toMatch(/^[0-9a-f]{16}$/);
    expect(metas[0].pHash256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('同名 fileName の 2 ソース（cbz 2倍化想定）→ imageMeta は 1 件だけ作成される（重複スキップガード）', async () => {
    const buf = await solidImage(100, 150, 200);
    const sources: ImageMetaSource[] = [
      { fileIndex: 0, entryIndex: 0, buffer: buf, filePath: '1.cbz', fileName: 'p001.jpg' },
      { fileIndex: 0, entryIndex: 1, buffer: buf, filePath: '1.cbz', fileName: 'p001.jpg' } // 重複
    ];
    await persistImageMetas(db, testContentId, sources);
    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(1);
  });

  it('fileName=null の 2 ソース（PDF 想定・別画像）→ 2 件作成される（ガード非適用）', async () => {
    const buf1 = await solidImage(255, 0, 0);
    const buf2 = await solidImage(0, 255, 0);
    const sources: ImageMetaSource[] = [
      { fileIndex: 0, entryIndex: 0, buffer: buf1, filePath: 'book.pdf', fileName: null },
      { fileIndex: 0, entryIndex: 1, buffer: buf2, filePath: 'book.pdf', fileName: null }
    ];
    await persistImageMetas(db, testContentId, sources);
    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(2);
  });

  it('onProgress が sources 件数ぶん呼ばれ最終値が sources.length になる', async () => {
    const buffers = await Promise.all([
      solidImage(255, 0, 0),
      solidImage(0, 255, 0),
      solidImage(0, 0, 255)
    ]);
    const sources: ImageMetaSource[] = buffers.map((buffer, idx) => ({
      fileIndex: 0,
      entryIndex: idx,
      buffer
    }));
    const calls: number[] = [];
    await persistImageMetas(db, testContentId, sources, (done) => calls.push(done));
    expect(calls).toHaveLength(3);
    expect(calls[calls.length - 1]).toBe(3);
  });

  it('onProgress 未指定でも動作が変わらない（後方互換）', async () => {
    const buf = await solidImage(100, 150, 200);
    const sources: ImageMetaSource[] = [{ fileIndex: 0, entryIndex: null, buffer: buf }];
    await expect(persistImageMetas(db, testContentId, sources)).resolves.toBeUndefined();
    const count = await db.imageMeta.count({ where: { contentId: testContentId } });
    expect(count).toBe(1);
  });
});
