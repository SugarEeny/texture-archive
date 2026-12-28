// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { isPdfBackedContent, computeTotalPages, resolvePageLocation } from '../viewerPaging';

const pdfContent = {
  contentTypeId: 'manga',
  path: 'purchase/1/42',
  contentFiles: [{ fileIndex: 0, fileName: 'book.pdf', length: 5 }]
};

const cbzContent = {
  contentTypeId: 'manga',
  path: 'purchase/1/43',
  contentFiles: [{ fileIndex: 0, fileName: 'book.cbz', length: 5 }]
};

const imageContent = {
  contentTypeId: 'image',
  path: 'purchase/1/44',
  contentFiles: [
    { fileIndex: 0, fileName: 'p1.jpg', length: null },
    { fileIndex: 1, fileName: 'p2.jpg', length: null }
  ]
};

describe('isPdfBackedContent', () => {
  it('最初の contentFile が .pdf なら true', () => {
    expect(isPdfBackedContent(pdfContent)).toBe(true);
  });

  it('.cbz は false', () => {
    expect(isPdfBackedContent(cbzContent)).toBe(false);
  });

  it('image（複数ファイル）は false', () => {
    expect(isPdfBackedContent(imageContent)).toBe(false);
  });

  it('contentFiles が空なら false', () => {
    expect(isPdfBackedContent({ ...pdfContent, contentFiles: [] })).toBe(false);
  });
});

describe('computeTotalPages - PDF', () => {
  it('PDF コンテンツは length（pdfinfo 由来）をページ数として返す', () => {
    expect(computeTotalPages(pdfContent)).toBe(5);
  });

  it('CBZ との共存確認（CBZ も length 使用）', () => {
    expect(computeTotalPages(cbzContent)).toBe(5);
  });
});

describe('resolvePageLocation - PDF', () => {
  it('PDF は isPdf:true, entryIndex=page-1 で返す', () => {
    const loc = resolvePageLocation(pdfContent, 3, '/data');
    expect(loc.isPdf).toBe(true);
    expect(loc.entryIndex).toBe(2); // page 3 → index 2
    expect(loc.absolutePath).toContain('book.pdf');
  });

  it('PDF は page=1 で entryIndex=0', () => {
    const loc = resolvePageLocation(pdfContent, 1, '/data');
    expect(loc.entryIndex).toBe(0);
  });

  it('ページ範囲外は Error を throw', () => {
    expect(() => resolvePageLocation(pdfContent, 6, '/data')).toThrow();
    expect(() => resolvePageLocation(pdfContent, 0, '/data')).toThrow();
  });

  it('CBZ は isPdf:false のまま（既存挙動維持）', () => {
    const loc = resolvePageLocation(cbzContent, 1, '/data');
    expect((loc as { isPdf?: boolean }).isPdf).toBeFalsy();
    expect(loc.entryIndex).toBe(0);
  });
});
