import { describe, expect, it } from 'vitest';
import type { DocBlock, DocumentModel } from './documentModel';
import { searchDocument } from './searchText';

function para(offset: number, text: string): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [] };
}
function model(blocks: DocBlock[]): DocumentModel {
  const last = blocks[blocks.length - 1];
  return { blocks, totalLength: last ? last.offset + last.text.length : 0, toc: [], images: new Map() };
}

describe('searchDocument', () => {
  const m = model([para(0, '吾輩は猫である'), para(8, '猫の名前はまだ無い。猫は可愛い')]);

  it('全ヒットのグローバルオフセットと前後文脈を返す', () => {
    const hits = searchDocument(m, '猫');
    expect(hits.map((h) => h.offset)).toEqual([3, 8, 18]);
    expect(hits[0].end).toBe(4);
    expect(hits[0].context).toContain('猫');
  });

  it('空クエリは空配列', () => {
    expect(searchDocument(m, '')).toEqual([]);
    expect(searchDocument(m, '  ')).toEqual([]);
  });

  it('NFC 正規化して濁点の合成/分解差を吸収する', () => {
    const withNfd = model([para(0, 'バラード'.normalize('NFD'))]);
    const query = 'バラード'.normalize('NFC');
    expect('バラード'.normalize('NFD')).not.toBe(query);
    const hits = searchDocument(withNfd, query);
    expect(hits).toHaveLength(1);
    expect(hits[0].offset).toBe(0);
  });

  it('最大件数で打ち切る', () => {
    const many = model([para(0, 'あ'.repeat(100))]);
    const hits = searchDocument(many, 'あ', 10);
    expect(hits).toHaveLength(10);
  });
});
