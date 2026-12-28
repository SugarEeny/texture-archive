import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePsdLayerComposite } from './usePsdLayerComposite';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getPsdLayerCompositeUrl: vi.fn(),
    describePageLoadFailure: vi.fn()
  }
}));

interface CreatedImage {
  src: string;
  resolve: () => void;
  reject: (err?: unknown) => void;
}

let createdImages: CreatedImage[];

class MockImage {
  src = '';
  decode(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      createdImages.push({ src: this.src, resolve, reject });
    });
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  createdImages = [];
  vi.stubGlobal('Image', MockImage);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('usePsdLayerComposite', () => {
  it('反転が空なら要求を出さず、即座に src=null を返す', async () => {
    const { result } = renderHook(() => usePsdLayerComposite(1, 5, 'stampA', new Set()));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(result.current.src).toBeNull();
    expect(result.current.applied.size).toBe(0);
    expect(result.current.pending).toBe(false);
    expect(api.getPsdLayerCompositeUrl).not.toHaveBeenCalled();
    expect(createdImages.length).toBe(0);
  });

  it('150ms のデバウンス後に合成画像を読み込む', async () => {
    vi.mocked(api.getPsdLayerCompositeUrl).mockReturnValue('composite://1/5/stampA/2');
    const { result } = renderHook(() => usePsdLayerComposite(1, 5, 'stampA', new Set([2])));

    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(createdImages.length).toBe(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(createdImages.length).toBe(1);
    expect(createdImages[0].src).toBe('composite://1/5/stampA/2');
    expect(result.current.pending).toBe(true);
  });

  it('decode() が完了したら src と applied を確定する', async () => {
    vi.mocked(api.getPsdLayerCompositeUrl).mockReturnValue('composite://url');
    const { result } = renderHook(() => usePsdLayerComposite(1, 5, 'stampA', new Set([2, 3])));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(createdImages.length).toBe(1);

    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.src).toBe('composite://url');
    expect(result.current.applied).toEqual(new Set([2, 3]));
    expect(result.current.pending).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('読み込み中は直前に確定した画像・反転集合を保つ', async () => {
    vi.mocked(api.getPsdLayerCompositeUrl)
      .mockReturnValueOnce('composite://first')
      .mockReturnValueOnce('composite://second');
    const { result, rerender } = renderHook(
      ({ flips }: { flips: ReadonlySet<number> }) => usePsdLayerComposite(1, 5, 'stampA', flips),
      { initialProps: { flips: new Set([2]) as ReadonlySet<number> } }
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.src).toBe('composite://first');

    rerender({ flips: new Set([3]) });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(createdImages.length).toBe(2);
    // 新しい反転はまだ決着していないので、直前に確定した画像のまま
    expect(result.current.src).toBe('composite://first');
    expect(result.current.applied).toEqual(new Set([2]));
    expect(result.current.pending).toBe(true);
  });

  it('反転が変わったら前の Image を捨て、後から decode しても反映しない', async () => {
    vi.mocked(api.getPsdLayerCompositeUrl)
      .mockReturnValueOnce('composite://first')
      .mockReturnValueOnce('composite://second');
    const { result, rerender } = renderHook(
      ({ flips }: { flips: ReadonlySet<number> }) => usePsdLayerComposite(1, 5, 'stampA', flips),
      { initialProps: { flips: new Set([2]) as ReadonlySet<number> } }
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(createdImages.length).toBe(1);

    rerender({ flips: new Set([3]) });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(createdImages.length).toBe(2);

    // 古い試行（flips=[2] 分）が今ごろ decode 完了しても無視される
    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.src).toBeNull();

    await act(async () => {
      createdImages[1].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.src).toBe('composite://second');
    expect(result.current.applied).toEqual(new Set([3]));
  });

  it('失敗したら理由を取得して error に出し、retry() で取り直す', async () => {
    vi.mocked(api.getPsdLayerCompositeUrl).mockReturnValue('composite://url');
    vi.mocked(api.describePageLoadFailure).mockResolvedValueOnce('形式に対応していません');
    const { result } = renderHook(() => usePsdLayerComposite(1, 5, 'stampA', new Set([2])));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await act(async () => {
      createdImages[0].reject(new Error('decode failed'));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.error).toBe('形式に対応していません');
    expect(result.current.pending).toBe(false);
    expect(result.current.src).toBeNull();
    expect(api.describePageLoadFailure).toHaveBeenCalledWith(
      'composite://url',
      expect.any(AbortSignal)
    );

    await act(async () => {
      result.current.retry();
    });
    // retry() はデバウンスを待たず即座に新しい Image を作る
    expect(createdImages.length).toBe(2);

    await act(async () => {
      createdImages[1].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.src).toBe('composite://url');
  });

  it('ページや stamp が変わったら確定値を即座に空へ戻す（鍵での導出）', async () => {
    vi.mocked(api.getPsdLayerCompositeUrl).mockReturnValue('composite://url');
    const { result, rerender } = renderHook(
      ({ page, stamp }: { page: number; stamp: string }) =>
        usePsdLayerComposite(1, page, stamp, new Set([2])),
      { initialProps: { page: 5, stamp: 'stampA' } }
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.src).toBe('composite://url');

    rerender({ page: 6, stamp: 'stampA' });
    // 次の効果が発火する前（タイマーを進める前）でも、鍵の不一致で同期的に空を返す
    expect(result.current.src).toBeNull();
    expect(result.current.applied.size).toBe(0);
  });
});
