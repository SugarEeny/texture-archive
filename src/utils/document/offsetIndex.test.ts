import { describe, expect, it } from 'vitest';
import type { DocBlock } from './documentModel';
import { buildFullText, findBlockIndexByOffset, hasValidOffsets } from './offsetIndex';

function paragraph(offset: number, text: string): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [] };
}

describe('buildFullText', () => {
  it('blocks の text を \\n 1文字区切りで連結する', () => {
    const blocks = [paragraph(0, 'あいう'), paragraph(4, 'かきく'), paragraph(8, '')];
    expect(buildFullText(blocks)).toBe('あいう\nかきく\n');
  });

  it('空配列は空文字列', () => {
    expect(buildFullText([])).toBe('');
  });
});

describe('hasValidOffsets', () => {
  it('不変条件 blocks[i+1].offset === blocks[i].offset + text.length + 1 を満たすと true', () => {
    expect(hasValidOffsets([paragraph(0, 'あいう'), paragraph(4, 'かき')])).toBe(true);
  });

  it('先頭 offset が 0 でなければ false', () => {
    expect(hasValidOffsets([paragraph(1, 'あ')])).toBe(false);
  });

  it('連結規則に反する offset があれば false', () => {
    expect(hasValidOffsets([paragraph(0, 'あいう'), paragraph(5, 'かき')])).toBe(false);
  });
});

describe('findBlockIndexByOffset', () => {
  // 正準形: 'あいう\nかきく\nさし' → block0=[0,3], 区切り=3, block1=[4,7], 区切り=7, block2=[8,10)
  const blocks = [paragraph(0, 'あいう'), paragraph(4, 'かきく'), paragraph(8, 'さし')];

  it('ブロック先頭・中間・末尾のオフセットはそのブロックを返す', () => {
    expect(findBlockIndexByOffset(blocks, 0)).toBe(0);
    expect(findBlockIndexByOffset(blocks, 2)).toBe(0);
    expect(findBlockIndexByOffset(blocks, 4)).toBe(1);
    expect(findBlockIndexByOffset(blocks, 9)).toBe(2);
  });

  it('ブロック間の区切り文字（\\n）位置は直前のブロックを返す', () => {
    expect(findBlockIndexByOffset(blocks, 3)).toBe(0);
    expect(findBlockIndexByOffset(blocks, 7)).toBe(1);
  });

  it('範囲外は端にクランプする', () => {
    expect(findBlockIndexByOffset(blocks, -5)).toBe(0);
    expect(findBlockIndexByOffset(blocks, 999)).toBe(2);
  });

  it('空配列は -1', () => {
    expect(findBlockIndexByOffset([], 0)).toBe(-1);
  });
});
