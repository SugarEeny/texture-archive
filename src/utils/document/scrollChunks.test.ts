import { describe, it, expect } from 'vitest';
import type { DocChunk } from './chunking';
import { chunkIndexOf, mountRangeFor, nextMountAction, resetMountFor } from './scrollChunks';

const chunk = (startOffset: number, endOffset: number): DocChunk => ({
  blockStart: 0,
  blockEnd: 0,
  startOffset,
  endOffset
});

/** 3チャンク（0-100 / 100-200 / 200-300） */
const CHUNKS = [chunk(0, 100), chunk(100, 200), chunk(200, 300)];

describe('nextMountAction', () => {
  /** 表示 500px / 読み進み量の最大 2000px */
  const box = (pos: number) => ({ pos, max: 2000, clientExtent: 500 });

  it('末尾まで1画面を切ったら次チャンクを継ぎ足す', () => {
    expect(nextMountAction({ start: 0, end: 0 }, 3, box(1600))).toBe('append');
  });

  it('先頭まで1画面を切ったら前チャンクを継ぎ足す', () => {
    expect(nextMountAction({ start: 1, end: 2 }, 3, box(400))).toBe('prepend');
  });

  it('中央にいる間は何もしない', () => {
    expect(nextMountAction({ start: 0, end: 0 }, 3, box(1000))).toBe('none');
  });

  it('最終チャンクまで載っていれば末尾に近づいても append しない', () => {
    expect(nextMountAction({ start: 0, end: 2 }, 3, box(2000))).toBe('none');
  });

  it('先頭チャンクが載っていれば先頭に近づいても prepend しない', () => {
    expect(nextMountAction({ start: 0, end: 1 }, 3, box(0))).toBe('none');
  });

  it('両端が同時に成立するとき（コンテンツが1画面未満）は append を優先する', () => {
    // max=0 → pos は常に 0 で「末尾にも先頭にも接している」
    const tiny = { pos: 0, max: 0, clientExtent: 500 };
    expect(nextMountAction({ start: 1, end: 1 }, 3, tiny)).toBe('append');
  });
});

describe('resetMountFor', () => {
  it('対象チャンクだけを載せた範囲にする', () => {
    expect(resetMountFor(2)).toEqual({ start: 2, end: 2 });
  });
});

describe('mountRangeFor', () => {
  const mount = { start: 1, end: 2 };

  it('対象チャンクが範囲内なら現在の範囲を保つ（参照も同一）', () => {
    expect(mountRangeFor(mount, 1)).toBe(mount);
    expect(mountRangeFor(mount, 2)).toBe(mount);
  });

  it('対象チャンクが範囲外なら、そのチャンクだけにリセットする（拡張ではない）', () => {
    expect(mountRangeFor(mount, 5)).toEqual({ start: 5, end: 5 });
    expect(mountRangeFor(mount, 0)).toEqual({ start: 0, end: 0 });
  });
});

describe('chunkIndexOf', () => {
  it('チャンク先頭のオフセット', () => {
    expect(chunkIndexOf(CHUNKS, 0)).toBe(0);
    expect(chunkIndexOf(CHUNKS, 100)).toBe(1);
    expect(chunkIndexOf(CHUNKS, 200)).toBe(2);
  });

  it('チャンク末尾のオフセット', () => {
    expect(chunkIndexOf(CHUNKS, 99)).toBe(0);
    expect(chunkIndexOf(CHUNKS, 199)).toBe(1);
  });

  it('範囲外は両端にクランプされる', () => {
    expect(chunkIndexOf(CHUNKS, -10)).toBe(0);
    expect(chunkIndexOf(CHUNKS, 9999)).toBe(2);
  });

  it('チャンクが無ければ 0', () => {
    expect(chunkIndexOf([], 50)).toBe(0);
  });
});
