import { describe, expect, it } from 'vitest';
import type { DocBlock, DocumentModel } from './documentModel';
import { snippetAt } from './snippet';

function para(offset: number, text: string): DocBlock {
  return { type: 'paragraph', offset, text, rubies: [], decorations: [] };
}

function model(blocks: DocBlock[]): DocumentModel {
  const last = blocks[blocks.length - 1];
  return {
    blocks,
    totalLength: last ? last.offset + last.text.length : 0,
    toc: [],
    images: new Map()
  };
}

describe('snippetAt', () => {
  const m = model([para(0, 'あいうえお'), para(6, 'かきくけこさしすせそ')]);

  it('指定オフセット位置から前方の文字列を抜き出す', () => {
    expect(snippetAt(m, 6, 5)).toBe('かきくけこ');
  });

  it('ブロックをまたいで連結する（区切りは空白に）', () => {
    expect(snippetAt(m, 3, 6)).toBe('えお かきく');
  });

  it('末尾を超える場合はあるだけ返す', () => {
    expect(snippetAt(m, 14, 20)).toBe('せそ');
  });

  it('画像プレースホルダ(U+FFFC)は除去する', () => {
    const withImg = model([para(0, 'あ￼い')]);
    expect(snippetAt(withImg, 0, 5)).toBe('あい');
  });
});
