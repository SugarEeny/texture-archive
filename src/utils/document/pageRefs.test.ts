import { describe, expect, it } from 'vitest';
import { refAt } from './pageRefs';

describe('refAt', () => {
  // チャンク0=3ページ / チャンク1=2ページ / チャンク2=4ページ
  const pagesOf = (i: number) => [3, 2, 4][i] ?? 1;
  const CHUNKS = 3;

  it('delta 0 は同じ位置', () => {
    expect(refAt({ chunkIndex: 1, page: 1 }, 0, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 1,
      page: 1
    });
  });

  it('同一チャンク内を前後に進む', () => {
    expect(refAt({ chunkIndex: 0, page: 0 }, 1, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 0,
      page: 1
    });
    expect(refAt({ chunkIndex: 0, page: 2 }, -1, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 0,
      page: 1
    });
    expect(refAt({ chunkIndex: 2, page: 0 }, 3, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 2,
      page: 3
    });
  });

  it('チャンク境界を前方へまたぐ', () => {
    expect(refAt({ chunkIndex: 0, page: 2 }, 1, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 1,
      page: 0
    });
    expect(refAt({ chunkIndex: 0, page: 2 }, 2, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 1,
      page: 1
    });
  });

  it('チャンク境界を後方へまたぐ', () => {
    expect(refAt({ chunkIndex: 1, page: 0 }, -1, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 0,
      page: 2
    });
    expect(refAt({ chunkIndex: 1, page: 0 }, -2, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 0,
      page: 1
    });
  });

  it('複数チャンクを一度にまたぐ（見開きは +3 まで要求する）', () => {
    // chunk0 page2 から3進む → chunk1(2ページ)を通り越して chunk2 の先頭
    expect(refAt({ chunkIndex: 0, page: 2 }, 3, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 2,
      page: 0
    });
    expect(refAt({ chunkIndex: 2, page: 0 }, -3, CHUNKS, pagesOf)).toEqual({
      chunkIndex: 0,
      page: 2
    });
  });

  it('文書末尾を超えたら null', () => {
    expect(refAt({ chunkIndex: 2, page: 3 }, 1, CHUNKS, pagesOf)).toBeNull();
    expect(refAt({ chunkIndex: 2, page: 2 }, 3, CHUNKS, pagesOf)).toBeNull();
  });

  it('文書先頭より前は null', () => {
    expect(refAt({ chunkIndex: 0, page: 0 }, -1, CHUNKS, pagesOf)).toBeNull();
    expect(refAt({ chunkIndex: 0, page: 1 }, -2, CHUNKS, pagesOf)).toBeNull();
  });

  it('チャンクが無ければ null', () => {
    expect(refAt({ chunkIndex: 0, page: 0 }, 0, 0, pagesOf)).toBeNull();
  });

  it('ページ数が 0 を返す壊れた推定でも停止する', () => {
    expect(refAt({ chunkIndex: 0, page: 0 }, 1, 2, () => 0)).toEqual({ chunkIndex: 1, page: 0 });
  });
});
