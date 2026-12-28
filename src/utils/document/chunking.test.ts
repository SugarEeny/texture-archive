import { describe, expect, it } from 'vitest';
import type { DocBlock } from './documentModel';
import { splitChunks } from './chunking';

function para(offset: number, text: string): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [] };
}
function heading(offset: number, text: string): DocBlock {
  return { type: 'heading', level: 2, offset, text, rubies: [], decorations: [] };
}
function pageBreak(offset: number): DocBlock {
  return { type: 'pageBreak', offset, text: '', rubies: [], decorations: [] };
}

/** 正準形どおりに offset を採番したブロック列を作る */
function seq(...makers: ((offset: number) => DocBlock)[]): DocBlock[] {
  const blocks: DocBlock[] = [];
  let offset = 0;
  for (const make of makers) {
    const b = make(offset);
    blocks.push(b);
    offset = b.offset + b.text.length + 1;
  }
  return blocks;
}

describe('splitChunks', () => {
  it('空ブロック列は空配列', () => {
    expect(splitChunks([], 100)).toEqual([]);
  });

  it('目標文字数以内なら1チャンク', () => {
    const blocks = seq(
      o => para(o, 'あああ'),
      o => para(o, 'いいい')
    );
    const chunks = splitChunks(blocks, 100);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ blockStart: 0, blockEnd: 2, startOffset: 0 });
    expect(chunks[0].endOffset).toBe(8); // 'あああ\nいいい\n'.length ではなく totalLength=7+1区切り込みで8
  });

  it('目標文字数を超えたらブロック境界で分割する', () => {
    const blocks = seq(
      o => para(o, 'あ'.repeat(10)),
      o => para(o, 'い'.repeat(10)),
      o => para(o, 'う'.repeat(10))
    );
    const chunks = splitChunks(blocks, 15);
    expect(chunks.map(c => [c.blockStart, c.blockEnd])).toEqual([
      [0, 2],
      [2, 3]
    ]);
    // チャンクは隙間なく連続する
    expect(chunks[0].endOffset).toBe(chunks[1].startOffset);
  });

  it('目標の半分を超えていれば見出しの直前で優先的に切る', () => {
    const blocks = seq(
      o => para(o, 'あ'.repeat(60)),
      o => heading(o, '第二章'),
      o => para(o, 'い'.repeat(60))
    );
    const chunks = splitChunks(blocks, 100);
    expect(chunks.map(c => [c.blockStart, c.blockEnd])).toEqual([
      [0, 1],
      [1, 3]
    ]);
  });

  it('目標の半分を超えていれば改ページの直前で優先的に切る', () => {
    const blocks = seq(
      o => para(o, 'あ'.repeat(60)),
      o => pageBreak(o),
      o => para(o, 'い'.repeat(60))
    );
    const chunks = splitChunks(blocks, 100);
    // 改ページはチャンク末尾ではなく次チャンク先頭に置く（末尾だと強制改ページが空カラムを生む）
    expect(chunks.map(c => [c.blockStart, c.blockEnd])).toEqual([
      [0, 1],
      [1, 3]
    ]);
  });

  it('改ページの直後に見出しが続くときも改ページの直前で切る', () => {
    const blocks = seq(
      o => para(o, 'あ'.repeat(60)),
      o => pageBreak(o),
      o => heading(o, '第二章'),
      o => para(o, 'い'.repeat(60))
    );
    const chunks = splitChunks(blocks, 100);
    // 見出し規則が先に成立すると改ページがチャンク末尾に残るため、改ページ規則を優先する
    expect(chunks.map(c => [c.blockStart, c.blockEnd])).toEqual([
      [0, 1],
      [1, 4]
    ]);
  });

  it('改ページがチャンク先頭に来ても空チャンクを作らない', () => {
    const blocks = seq(
      o => para(o, 'あ'),
      o => pageBreak(o),
      o => para(o, 'い')
    );
    const chunks = splitChunks(blocks, 2);
    expect(chunks.map(c => [c.blockStart, c.blockEnd])).toEqual([
      [0, 1],
      [1, 3]
    ]);
    expect(chunks.every(c => c.blockEnd > c.blockStart)).toBe(true);
  });

  it('チャンク列は全ブロックを漏れなく被覆する', () => {
    const blocks = seq(...Array.from({ length: 50 }, () => (o: number) => para(o, 'あ'.repeat(7))));
    const chunks = splitChunks(blocks, 40);
    expect(chunks[0].blockStart).toBe(0);
    expect(chunks[chunks.length - 1].blockEnd).toBe(50);
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i].blockStart).toBe(chunks[i - 1].blockEnd);
      expect(chunks[i].startOffset).toBe(chunks[i - 1].endOffset);
    }
  });
});
