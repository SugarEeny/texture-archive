// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../helpers/cbzReader', () => ({
  readCbzPage: vi.fn().mockResolvedValue({
    buffer: Buffer.from('fake-image-data'),
    mimeType: 'image/jpeg'
  })
}));
vi.mock('../../helpers/pdf/pdfRender', () => ({
  renderPdfPage: vi.fn().mockResolvedValue(Buffer.from('fake-pdf-png-data'))
}));
vi.mock('../../helpers/thumbnail', () => ({
  processThumbnail: vi.fn().mockImplementation((buf: Buffer) => Promise.resolve(buf))
}));
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    existsSync: vi.fn().mockReturnValue(false),
    readdirSync: vi.fn().mockReturnValue([]),
    promises: {
      ...(actual as unknown as { promises: Record<string, unknown> }).promises,
      readdir: vi.fn().mockResolvedValue([]),
      readFile: vi.fn().mockResolvedValue(Buffer.from('fake-image-data')),
      writeFile: vi.fn().mockResolvedValue(undefined),
      unlink: vi.fn().mockResolvedValue(undefined)
    },
    default: {
      existsSync: vi.fn().mockReturnValue(false),
      readdirSync: vi.fn().mockReturnValue([]),
      promises: {
        readdir: vi.fn().mockResolvedValue([]),
        readFile: vi.fn().mockResolvedValue(Buffer.from('fake-image-data')),
        writeFile: vi.fn().mockResolvedValue(undefined),
        unlink: vi.fn().mockResolvedValue(undefined)
      }
    }
  };
});
vi.mock('../../helpers/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../helpers/storage')>();
  return {
    ...actual,
    buildContentPath: vi.fn().mockResolvedValue('/tmp/content-path'),
    ensureDir: vi.fn(),
    toDataRelativePath: vi.fn().mockReturnValue('contents/1/thumbnail.webp')
  };
});

import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { createContentsThumbnailFromPageRouter } from './thumbnailFromPage';
import { renderPdfPage } from '../../helpers/pdf/pdfRender';
import { buildPsdBuffer } from '../../test/fixtures/psdFixtures';
import { resetRenderedImageStoreForTest } from '../../helpers/renderedImage/renderedImageStore';

const testDbPath = path.resolve(__dirname, '../../../prisma/test23.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use('/api', createContentsThumbnailFromPageRouter(db, '/tmp/test-data'));

let mangaContentId: number;
let imageContentId: number;
let pdfContentId: number;

beforeEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: 'イラスト' },
    update: {}
  });
  const manga = await db.content.create({
    data: { title: 'テスト漫画', contentTypeId: 'manga', path: 'contents/1' }
  });
  await db.contentFile.create({
    data: { contentId: manga.id, fileIndex: 0, fileName: 'vol1.cbz', length: 100 }
  });
  mangaContentId = manga.id;

  const image = await db.content.create({
    data: { title: 'テスト画像', contentTypeId: 'image', path: 'contents/2' }
  });
  await db.contentFile.createMany({
    data: [
      { contentId: image.id, fileIndex: 0, fileName: 'img001.jpg', length: 1 },
      { contentId: image.id, fileIndex: 1, fileName: 'img002.jpg', length: 1 }
    ]
  });
  imageContentId = image.id;

  const pdf = await db.content.create({
    data: { title: 'テストPDF', contentTypeId: 'manga', path: 'contents/3' }
  });
  await db.contentFile.create({
    data: { contentId: pdf.id, fileIndex: 0, fileName: 'book.pdf', length: 3 }
  });
  pdfContentId = pdf.id;
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  vi.clearAllMocks();
});

describe('POST /api/contents/:id/thumbnail/from-page', () => {
  it('manga: ページ参照でサムネイルを保存し thumbnailUrl を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/${mangaContentId}/thumbnail/from-page`)
      .send({ page: 1 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.thumbnailUrl).toBe(`/api/media/${mangaContentId}/thumbnail`);
  });

  it('image: ページ参照でサムネイルを保存する', async () => {
    const res = await request(app)
      .post(`/api/contents/${imageContentId}/thumbnail/from-page`)
      .send({ page: 1 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app)
      .post('/api/contents/99999/thumbnail/from-page')
      .send({ page: 1 });
    expect(res.status).toBe(404);
  });

  it('page が無効（0）は 400', async () => {
    const res = await request(app)
      .post(`/api/contents/${mangaContentId}/thumbnail/from-page`)
      .send({ page: 0 });
    expect(res.status).toBe(400);
  });

  it('page が範囲外は 404', async () => {
    const res = await request(app)
      .post(`/api/contents/${mangaContentId}/thumbnail/from-page`)
      .send({ page: 9999 });
    expect(res.status).toBe(404);
  });

  it('pdf: ページ参照でサムネイルを保存し thumbnailUrl を返す', async () => {
    const res = await request(app)
      .post(`/api/contents/${pdfContentId}/thumbnail/from-page`)
      .send({ page: 2 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.thumbnailUrl).toBe(`/api/media/${pdfContentId}/thumbnail`);
  });

  it('pdf: renderPdfPage が正しい引数（absolutePath, page, 512）で呼ばれる', async () => {
    vi.clearAllMocks();
    await request(app).post(`/api/contents/${pdfContentId}/thumbnail/from-page`).send({ page: 2 });
    const mockRender = renderPdfPage as ReturnType<typeof vi.fn>;
    expect(mockRender).toHaveBeenCalledTimes(1);
    const [calledPath, calledPage, calledLongEdge] = mockRender.mock.calls[0];
    expect(calledPath).toContain('book.pdf');
    expect(calledPage).toBe(2);
    expect(calledLongEdge).toBe(512);
  });

  it('pdf: 範囲外ページ（>length）は 404', async () => {
    const res = await request(app)
      .post(`/api/contents/${pdfContentId}/thumbnail/from-page`)
      .send({ page: 9999 });
    expect(res.status).toBe(404);
  });

  it('viewable でない contentType は 400', async () => {
    await db.contentType.upsert({
      where: { id: 'novel' },
      create: { id: 'novel', name: '小説' },
      update: {}
    });
    const novel = await db.content.create({
      data: { title: 'テスト小説', contentTypeId: 'novel', path: 'contents/3' }
    });
    const res = await request(app)
      .post(`/api/contents/${novel.id}/thumbnail/from-page`)
      .send({ page: 1 });
    expect(res.status).toBe(400);
    await db.content.delete({ where: { id: novel.id } });
  });

  // psd: 描画マスタ経由（fs は全体を mock しているが、'fs' の spread されなかった
  // 関数（mkdtempSync/writeFileSync/rmSync）は実体のまま。renderedImageStore /
  // readImageSource は 'fs/promises' を直接 import しており mock 対象外なので、
  // content.path を実在の絶対パスにすれば描画そのものは実ファイルで検証できる
  describe('psd（描画マスタ経由）', () => {
    let psdTmpDir: string;

    beforeEach(() => {
      resetRenderedImageStoreForTest();
      psdTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-thumbfrompage-psd-'));
    });

    afterEach(() => {
      fs.rmSync(psdTmpDir, { recursive: true, force: true });
    });

    async function setupPsdContent(buffer: Buffer): Promise<number> {
      fs.writeFileSync(path.join(psdTmpDir, 'page1.psd'), buffer);
      const content = await db.content.create({
        data: { title: 'テストPSD', contentTypeId: 'image', path: psdTmpDir }
      });
      await db.contentFile.create({
        data: { contentId: content.id, fileIndex: 0, fileName: 'page1.psd', length: null }
      });
      return content.id;
    }

    it('psd のページからサムネイルを保存できる（実際に描画マスタ=webp が処理される）', async () => {
      const psdContentId = await setupPsdContent(buildPsdBuffer({ width: 12, height: 8 }));
      const res = await request(app)
        .post(`/api/contents/${psdContentId}/thumbnail/from-page`)
        .send({ page: 1 });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      // processThumbnail はモックで恒等関数なので、書き込まれたバイト列がそのまま
      // 描画結果になる。fake-image-data（従来の fs.promises.readFile モック値）ではなく
      // 実際に psd を描画した WebP（RIFF....WEBP）になっていることを確認する。
      // thumbnailFromPage.ts は `import fs from 'fs'`（default import）なので、
      // vi.mock ファクトリの `default.promises` 側（top-level の `promises` とは別インスタンス）
      // を見る必要がある
      const mockedFs = fs as unknown as {
        default: { promises: { writeFile: ReturnType<typeof vi.fn> } };
      };
      const writeFileMock = mockedFs.default.promises.writeFile;
      const writtenBuffer = writeFileMock.mock.calls.at(-1)?.[1] as Buffer;
      expect(writtenBuffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(writtenBuffer.subarray(8, 12).toString('ascii')).toBe('WEBP');
      await db.content.delete({ where: { id: psdContentId } });
    });

    it('壊れた psd は 422', async () => {
      const brokenContentId = await setupPsdContent(Buffer.from('NOT-A-VALID-PSD'));
      const res = await request(app)
        .post(`/api/contents/${brokenContentId}/thumbnail/from-page`)
        .send({ page: 1 });
      expect(res.status).toBe(422);
      await db.content.delete({ where: { id: brokenContentId } });
    });
  });
});
