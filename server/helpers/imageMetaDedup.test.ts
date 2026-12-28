import { describe, it, expect } from 'vitest';
import { pickDuplicateImageMetaIds, type DedupRow } from './imageMetaDedup';

function row(
  id: number,
  opts: {
    contentId?: number;
    filePath?: string | null;
    fileName?: string | null;
    entryIndex?: number | null;
    pHash64?: string;
    pHash256?: string;
  } = {}
): DedupRow {
  return {
    id,
    contentId: opts.contentId ?? 1,
    filePath: opts.filePath !== undefined ? opts.filePath : '1.cbz',
    fileName: opts.fileName !== undefined ? opts.fileName : 'p001.jpg',
    entryIndex: opts.entryIndex !== undefined ? opts.entryIndex : 0,
    pHash64: opts.pHash64 ?? 'a'.repeat(16),
    pHash256: opts.pHash256 ?? 'a'.repeat(64)
  };
}

describe('pickDuplicateImageMetaIds', () => {
  it('重複なし: 行が 1 件のみ → 削除 id なし', () => {
    expect(pickDuplicateImageMetaIds([row(1)])).toEqual([]);
  });

  it('2倍化 cbz: 同一 (contentId,filePath,fileName,pHash) で entryIndex 違い 2 行 → 後者の id を返す', () => {
    const rows = [
      row(1, { entryIndex: 0 }),
      row(2, { entryIndex: 1 }) // 同一キー、entryIndex が大きい → 削除対象
    ];
    expect(pickDuplicateImageMetaIds(rows)).toEqual([2]);
  });

  it('entryIndex 昇順で先頭保持: entryIndex=1 が先に現れても entryIndex=0 を保持', () => {
    const rows = [
      row(10, { entryIndex: 1 }), // 先に挿入されているが entryIndex が大きい
      row(5, { entryIndex: 0 }) // entryIndex が小さい → 保持
    ];
    const deleteIds = pickDuplicateImageMetaIds(rows);
    expect(deleteIds).toEqual([10]);
    expect(deleteIds).not.toContain(5);
  });

  it('PDF: filePath 同・fileName=null・pHash 異なる 3 行 → 削除なし', () => {
    const rows = [
      row(1, {
        filePath: 'book.pdf',
        fileName: null,
        entryIndex: 0,
        pHash64: 'a'.repeat(16),
        pHash256: 'a'.repeat(64)
      }),
      row(2, {
        filePath: 'book.pdf',
        fileName: null,
        entryIndex: 1,
        pHash64: 'b'.repeat(16),
        pHash256: 'b'.repeat(64)
      }),
      row(3, {
        filePath: 'book.pdf',
        fileName: null,
        entryIndex: 2,
        pHash64: 'c'.repeat(16),
        pHash256: 'c'.repeat(64)
      })
    ];
    expect(pickDuplicateImageMetaIds(rows)).toEqual([]);
  });

  it('files モード: filePath 異・fileName=null → 削除なし', () => {
    const rows = [
      row(1, {
        filePath: 'a.jpg',
        fileName: null,
        entryIndex: null,
        pHash64: 'a'.repeat(16),
        pHash256: 'a'.repeat(64)
      }),
      row(2, {
        filePath: 'b.jpg',
        fileName: null,
        entryIndex: null,
        pHash64: 'a'.repeat(16),
        pHash256: 'a'.repeat(64)
      })
    ];
    expect(pickDuplicateImageMetaIds(rows)).toEqual([]);
  });

  it('別コンテンツで同一 pHash・同一 fileName → contentId が異なるので削除なし', () => {
    const rows = [
      row(1, { contentId: 1, filePath: '1.cbz', fileName: 'p001.jpg', entryIndex: 0 }),
      row(2, { contentId: 2, filePath: '1.cbz', fileName: 'p001.jpg', entryIndex: 0 })
    ];
    expect(pickDuplicateImageMetaIds(rows)).toEqual([]);
  });

  it('視覚同一・fileName 異（別エントリ名）→ 削除なし', () => {
    const rows = [
      row(1, { fileName: 'p001.jpg', entryIndex: 0 }),
      row(2, { fileName: 'p002.jpg', entryIndex: 1 }) // fileName が違う → 別グループ
    ];
    expect(pickDuplicateImageMetaIds(rows)).toEqual([]);
  });

  it('3 行重複: entryIndex=0,1,2 → entryIndex=1,2 を削除対象（id 順）', () => {
    const rows = [row(3, { entryIndex: 2 }), row(1, { entryIndex: 0 }), row(2, { entryIndex: 1 })];
    const deleteIds = pickDuplicateImageMetaIds(rows).sort((a, b) => a - b);
    expect(deleteIds).toEqual([2, 3]);
  });
});
