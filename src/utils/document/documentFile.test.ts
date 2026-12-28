import { describe, expect, it } from 'vitest';
import { documentKindOf, findDocumentFile } from './documentFile';

describe('documentKindOf', () => {
  it('拡張子から種別を判定する（大文字小文字非依存）', () => {
    expect(documentKindOf('novel.txt')).toBe('txt');
    expect(documentKindOf('BOOK.EPUB')).toBe('epub');
    expect(documentKindOf('archive.zip')).toBeNull();
    expect(documentKindOf(null)).toBeNull();
  });
});

describe('findDocumentFile', () => {
  it('最初の対応ファイルを fileIndex 付きで返す', () => {
    const files = [
      { fileIndex: 0, fileName: 'cover.png' },
      { fileIndex: 1, fileName: '本文.txt' }
    ];
    expect(findDocumentFile(files)).toEqual({ fileIndex: 1, fileName: '本文.txt', kind: 'txt' });
  });

  it('対応ファイルが無ければ null（Web小説などファイル無し novel のガード）', () => {
    expect(findDocumentFile([])).toBeNull();
    expect(findDocumentFile([{ fileIndex: 0, fileName: 'a.zip' }])).toBeNull();
  });
});
