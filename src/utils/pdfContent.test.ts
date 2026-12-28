import { describe, it, expect } from 'vitest';
import { isPdfBackedDetail } from './pdfContent';
import type { ContentDetailFile } from '../types/ui';

function file(fileIndex: number, fileName: string | null): ContentDetailFile {
  return { fileIndex, fileName, length: null, fileSize: null };
}

describe('isPdfBackedDetail', () => {
  it('空配列は false', () => {
    expect(isPdfBackedDetail([])).toBe(false);
  });

  it('undefined は false', () => {
    expect(isPdfBackedDetail(undefined)).toBe(false);
  });

  it('fileIndex=0 が .pdf なら true', () => {
    expect(isPdfBackedDetail([file(0, 'book.pdf')])).toBe(true);
  });

  it('fileIndex=0 が .pdf でなければ false', () => {
    expect(isPdfBackedDetail([file(0, 'book.cbz')])).toBe(false);
  });

  it('大文字 .PDF も true', () => {
    expect(isPdfBackedDetail([file(0, 'BOOK.PDF')])).toBe(true);
  });

  it('fileIndex=0 が .pdf でも、配列の並び順に依らず正しく判定する', () => {
    // 配列が fileIndex 昇順でなくても fileIndex=0 を見つける
    expect(isPdfBackedDetail([file(1, 'cover.jpg'), file(0, 'book.pdf')])).toBe(true);
  });

  it('fileIndex=0 が非 .pdf で別要素が .pdf でも false', () => {
    expect(isPdfBackedDetail([file(0, 'book.cbz'), file(1, 'extra.pdf')])).toBe(false);
  });

  it('fileName が null の場合は false', () => {
    expect(isPdfBackedDetail([file(0, null)])).toBe(false);
  });
});
