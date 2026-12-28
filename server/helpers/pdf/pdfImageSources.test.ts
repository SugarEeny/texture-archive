// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDb } from '../prismaClient';
import path from 'path';
import { persistImageMetas } from '../imageMetaCompute';
import { pdfImageSources } from './pdfImageSources';
import { getPdfPageCount, getPdfPageImageSizes } from './pdfInfo';

// content / imageMeta を無条件 deleteMany するため専用 numbered DB を使う。
// 過去に test2.db から逃がした先の test3.db も contents/delete と重複していたため、そちらを test92 へ動かした
const testDbPath = path.resolve(__dirname, '../../../prisma/test3.db');
const db = createDb(`file:${testDbPath}`);

const FIXTURE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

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
    data: { title: 'PDFテスト', contentTypeId: 'manga' }
  });
  testContentId = content.id;
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.content.deleteMany();
});

describe('pdfImageSources + persistImageMetas', () => {
  it('fixture PDF 全ページの pHash が非空・entryIndex が連番・width/height > 0 で保存される', async () => {
    const pageCount = await getPdfPageCount(FIXTURE_PDF);
    const sizes = await getPdfPageImageSizes(FIXTURE_PDF);

    // 修正前は pHash64/pHash256 が '' で保存されていた（RED）
    await persistImageMetas(db, testContentId, pdfImageSources(FIXTURE_PDF, pageCount, sizes));

    const metas = await db.imageMeta.findMany({
      where: { contentId: testContentId },
      orderBy: { entryIndex: 'asc' }
    });

    expect(metas).toHaveLength(pageCount);
    metas.forEach((m, idx) => {
      expect(m.entryIndex).toBe(idx);
      // 非空 pHash（これが今回の修正の本質）
      expect(m.pHash64).toMatch(/^[0-9a-f]{16}$/);
      expect(m.pHash256).toMatch(/^[0-9a-f]{64}$/);
      // ネイティブ寸法またはフォールバック値が入っている
      expect((m.width ?? 0) > 0).toBe(true);
      expect((m.height ?? 0) > 0).toBe(true);
    });
  }, 30_000); // poppler render 込みでタイムアウトに余裕を持たせる
});
