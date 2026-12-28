import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useArtworkPalette, resetArtworkPaletteCacheForTest } from './useArtworkPalette';

// jsdom には canvas も画像の decode も無いのでブラウザ API をモックする。
// 色の選び方そのものは artworkPalette.test.ts で確かめるので、ここでは読み込みの流れだけ見る
const imageCtor = vi.fn();
const drawImage = vi.fn();
let decodeImpl: () => Promise<void>;
let pixels: number[];
let getImageDataImpl: () => { data: Uint8ClampedArray };

class FakeImage {
  src = '';
  constructor() {
    imageCtor();
  }
  decode() {
    return decodeImpl();
  }
}

const RED = [220, 30, 40, 255];
const GRAY = [128, 128, 128, 255];

beforeEach(() => {
  resetArtworkPaletteCacheForTest();
  imageCtor.mockClear();
  drawImage.mockClear();
  decodeImpl = () => Promise.resolve();
  pixels = RED;
  getImageDataImpl = () => ({ data: new Uint8ClampedArray(pixels) });
  vi.stubGlobal('Image', FakeImage);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag !== 'canvas') return document.createElementNS('http://www.w3.org/1999/xhtml', tag);
    return {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage, getImageData: () => getImageDataImpl() })
    };
  }) as unknown as typeof document.createElement);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useArtworkPalette', () => {
  it('url が null なら null（Image も作らない）', () => {
    const { result } = renderHook(() => useArtworkPalette(null));
    expect(result.current).toBeNull();
    expect(imageCtor).not.toHaveBeenCalled();
  });

  it('32×32 に縮めて読み、色相と鮮やかさの配列を返す', async () => {
    const { result } = renderHook(() => useArtworkPalette('/a.jpg'));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current?.[0].c).toBeGreaterThan(0.1);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 32, 32);
  });

  // [] は「灰色の濃淡で敷く」、null は「敷かない」。白黒のジャケットを読み込み失敗と取り違えない
  it('色の取れない絵は null でなく空配列', async () => {
    pixels = GRAY;
    const { result } = renderHook(() => useArtworkPalette('/gray.jpg'));
    await waitFor(() => expect(result.current).toEqual([]));
  });

  it('2 回目（キャッシュ）は Image を作らず同期で返す', async () => {
    const first = renderHook(() => useArtworkPalette('/a.jpg'));
    await waitFor(() => expect(first.result.current).not.toBeNull());
    const second = renderHook(() => useArtworkPalette('/a.jpg'));
    expect(second.result.current).toHaveLength(1);
    expect(imageCtor).toHaveBeenCalledTimes(1);
  });

  it('同じ url の同時要求は 1 回の読み込みに畳む', async () => {
    const a = renderHook(() => useArtworkPalette('/a.jpg'));
    const b = renderHook(() => useArtworkPalette('/a.jpg'));
    await waitFor(() => expect(a.result.current).not.toBeNull());
    await waitFor(() => expect(b.result.current).not.toBeNull());
    expect(imageCtor).toHaveBeenCalledTimes(1);
  });

  it('decode が失敗したら null', async () => {
    decodeImpl = () => Promise.reject(new Error('bad image'));
    const { result } = renderHook(() => useArtworkPalette('/bad.jpg'));
    await waitFor(() => expect(imageCtor).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toBeNull();
  });

  it('getImageData が例外（canvas 汚染）なら null', async () => {
    getImageDataImpl = () => {
      throw new DOMException('tainted', 'SecurityError');
    };
    const { result } = renderHook(() => useArtworkPalette('/cors.jpg'));
    await waitFor(() => expect(imageCtor).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toBeNull();
  });

  it('url が変わったら古い結果を返さず、新しい結果になる', async () => {
    const { result, rerender } = renderHook(({ u }) => useArtworkPalette(u), {
      initialProps: { u: '/a.jpg' as string | null }
    });
    await waitFor(() => expect(result.current).toHaveLength(1));

    pixels = GRAY;
    rerender({ u: '/b.jpg' });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual([]));

    rerender({ u: null });
    expect(result.current).toBeNull();
  });

  it('LRU は 50 件を超えたら古い url から捨てる', async () => {
    for (let i = 0; i < 51; i++) {
      const { result, unmount } = renderHook(() => useArtworkPalette(`/img${i}.jpg`));
      await waitFor(() => expect(result.current).not.toBeNull());
      unmount();
    }
    imageCtor.mockClear();
    const oldest = renderHook(() => useArtworkPalette('/img0.jpg'));
    expect(oldest.result.current).toBeNull();
    await waitFor(() => expect(imageCtor).toHaveBeenCalledTimes(1));
  });
});
