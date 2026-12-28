import { describe, it, expect } from 'vitest';
import { isPdfBackedFiles, nthFileByIndex, sortFilesByIndex } from './viewerPageMapping';

const file = (fileIndex: number, fileName: string | null) => ({ fileIndex, fileName });

describe('sortFilesByIndex', () => {
  it('fileIndex 昇順に並べ替える', () => {
    const files = [file(2, 'c'), file(0, 'a'), file(1, 'b')];
    expect(sortFilesByIndex(files).map((f) => f.fileName)).toEqual(['a', 'b', 'c']);
  });

  it('元の配列は変更しない', () => {
    const files = [file(2, 'c'), file(0, 'a')];
    sortFilesByIndex(files);
    expect(files.map((f) => f.fileName)).toEqual(['c', 'a']);
  });
});

describe('isPdfBackedFiles', () => {
  it('先頭ファイル（fileIndex 最小）が .pdf なら true（大文字小文字問わず）', () => {
    expect(isPdfBackedFiles([file(0, 'book.PDF')])).toBe(true);
  });

  it('渡された配列の並び順に依存しない（fileIndex でソートしてから先頭を見る）', () => {
    const files = [file(1, 'a.png'), file(0, 'book.pdf')];
    expect(isPdfBackedFiles(files)).toBe(true);
  });

  it('先頭ファイルが .pdf でなければ false', () => {
    expect(isPdfBackedFiles([file(0, 'a.png'), file(1, 'b.pdf')])).toBe(false);
  });

  it('files が空なら false', () => {
    expect(isPdfBackedFiles([])).toBe(false);
  });
});

describe('nthFileByIndex', () => {
  it('fileIndex 順の n 番目（1 始まり）を返す', () => {
    const files = [file(0, 'a'), file(1, 'b'), file(2, 'c')];
    expect(nthFileByIndex(files, 2)?.fileName).toBe('b');
  });

  it('並び順に依存しない', () => {
    const files = [file(2, 'c'), file(0, 'a'), file(1, 'b')];
    expect(nthFileByIndex(files, 1)?.fileName).toBe('a');
  });

  it('範囲外（n がファイル数を超える）なら undefined', () => {
    expect(nthFileByIndex([file(0, 'a')], 2)).toBeUndefined();
  });

  it('n が 0 以下も範囲外として undefined', () => {
    expect(nthFileByIndex([file(0, 'a')], 0)).toBeUndefined();
  });
});
