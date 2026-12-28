// @vitest-environment node
/**
 * finalizePdfContent ユニットテスト
 * - contentFile.length が pageCount に更新される
 * - imageMeta が pageCount 件生成される
 * - existingThumbnailPath=null のときカバーが生成される（スキップガードも）
 * - コールバックが呼ばれる
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../prismaClient';
import { finalizePdfContent } from './finalizePdfContent';
import { getPdfPageCount } from './pdfInfo';

const testDbPath = path.resolve(__dirname, '../../../prisma/test14.db');
const db = createDb(`file:${testDbPath}`);
const SAMPLE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

let testDataDir: string;

beforeEach(async () => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-fpdf-'));
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

async function setupContent() {
  const content = await db.content.create({
    data: { title: 'pdf-test', contentTypeId: 'manga' }
  });
  // createContentFiles が PDF に対して null length で作成するのを模倣
  await db.contentFile.create({
    data: {
      contentId: content.id,
      fileIndex: 0,
      fileName: 'sample.pdf',
      length: null,
      fileSize: BigInt(0)
    }
  });
  return content;
}

describe('finalizePdfContent', () => {
  it('contentFile.length が pageCount に更新される', async () => {
    const content = await setupContent();
    const expected = await getPdfPageCount(SAMPLE_PDF);

    await finalizePdfContent({
      db,
      contentId: content.id,
      pdfFilePath: SAMPLE_PDF,
      thumbDir: testDataDir,
      dataDir: testDataDir,
      existingThumbnailPath: 'already/set.webp'
    });

    const cf = await db.contentFile.findFirst({ where: { contentId: content.id } });
    expect(cf?.length).toBe(expected);
    expect(cf?.length).toBeGreaterThan(0);
  }, 30_000);

  it('imageMeta が pageCount 件生成される', async () => {
    const content = await setupContent();
    const expected = await getPdfPageCount(SAMPLE_PDF);

    await finalizePdfContent({
      db,
      contentId: content.id,
      pdfFilePath: SAMPLE_PDF,
      thumbDir: testDataDir,
      dataDir: testDataDir,
      existingThumbnailPath: 'already/set.webp'
    });

    const metas = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(metas.length).toBe(expected);
  }, 30_000);

  it('existingThumbnailPath=null のときカバーが生成される', async () => {
    const content = await setupContent();

    await finalizePdfContent({
      db,
      contentId: content.id,
      pdfFilePath: SAMPLE_PDF,
      thumbDir: testDataDir,
      dataDir: testDataDir,
      existingThumbnailPath: null
    });

    const updated = await db.content.findUnique({ where: { id: content.id } });
    expect(updated?.thumbnailPath).toBeTruthy();
    expect(fs.existsSync(path.join(testDataDir, 'thumbnail.webp'))).toBe(true);
  }, 30_000);

  it('existingThumbnailPath が設定済みのときカバー生成をスキップする', async () => {
    const content = await setupContent();

    await finalizePdfContent({
      db,
      contentId: content.id,
      pdfFilePath: SAMPLE_PDF,
      thumbDir: testDataDir,
      dataDir: testDataDir,
      existingThumbnailPath: 'original.webp'
    });

    const updated = await db.content.findUnique({ where: { id: content.id } });
    expect(updated?.thumbnailPath).toBeNull(); // content.thumbnailPath は変更されない
    expect(fs.existsSync(path.join(testDataDir, 'thumbnail.webp'))).toBe(false);
  }, 30_000);

  it('onAnalyzing と buildHashProgress コールバックが呼ばれる', async () => {
    const content = await setupContent();
    const expected = await getPdfPageCount(SAMPLE_PDF);
    const analyzingCalls: number[] = [];
    const progressCalls: number[] = [];

    await finalizePdfContent({
      db,
      contentId: content.id,
      pdfFilePath: SAMPLE_PDF,
      thumbDir: testDataDir,
      dataDir: testDataDir,
      existingThumbnailPath: 'skip',
      onAnalyzing: () => analyzingCalls.push(1),
      buildHashProgress: (_total) => (done) => progressCalls.push(done)
    });

    expect(analyzingCalls).toHaveLength(1);
    expect(progressCalls.length).toBeGreaterThan(0);
    expect(progressCalls[progressCalls.length - 1]).toBe(expected);
  }, 30_000);
});
