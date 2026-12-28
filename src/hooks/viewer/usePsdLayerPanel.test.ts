import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePsdLayerPanel } from './usePsdLayerPanel';
import { api } from '../../services/api';
import type { PsdLayerNodeDto, PsdPageLayersResponse } from '../../types/psdLayers';

// 下位の 2 フック（usePsdLayerTree / usePsdLayerComposite）はモックしない
// （.claude/rules/testing.md: 自前のモジュールはモックしない）。外部依存の api だけをモックする
vi.mock('../../services/api', () => ({
  api: {
    getPsdLayers: vi.fn(),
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

const LAYERS: PsdLayerNodeDto[] = [
  {
    id: 1,
    name: 'レイヤー1',
    kind: 'layer',
    visible: true,
    renderable: true,
    clipped: false,
    thumb: 0
  },
  {
    id: 2,
    name: '調整レイヤー',
    kind: 'layer',
    visible: true,
    renderable: false,
    clipped: false,
    thumb: 1
  }
];

function makeTree(stamp: string, layers: PsdLayerNodeDto[] = LAYERS): PsdPageLayersResponse {
  return { stamp, nodeCount: layers.length, thumbs: { columns: 4 }, layers };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  createdImages = [];
  vi.stubGlobal('Image', MockImage);
  vi.mocked(api.getPsdLayers).mockResolvedValue(makeTree('stampA'));
  vi.mocked(api.getPsdLayerCompositeUrl).mockImplementation(
    (id, n, stamp, flips) =>
      `composite://${id}/${n}/${stamp}/${[...flips].sort((a, b) => a - b).join(',')}`
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 帯を開いて木の取得（400ms 滞在）を完了させる */
async function waitForTree() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
}

describe('usePsdLayerPanel', () => {
  it('対象ページが無ければ非表示（open にしても visible は false のまま）', () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, null));

    act(() => {
      result.current.toggleOpen();
    });

    expect(result.current.visible).toBe(false);
    expect(api.getPsdLayers).not.toHaveBeenCalled();
  });

  it('ページ移動で反転が空になる（保存時の状態に戻る）', async () => {
    const { result, rerender } = renderHook(
      ({ page }: { page: number | null }) => usePsdLayerPanel(1, page),
      { initialProps: { page: 5 } }
    );
    act(() => {
      result.current.toggleOpen();
    });
    await waitForTree();
    act(() => {
      result.current.toggle(1);
    });
    expect(result.current.flips).toEqual(new Set([1]));

    rerender({ page: 6 });
    expect(result.current.flips.size).toBe(0);
  });

  it('close() は反転を保つ（閉じても flips は変わらない）', async () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, 5));
    act(() => {
      result.current.toggleOpen();
    });
    await waitForTree();
    act(() => {
      result.current.toggle(1);
    });
    expect(result.current.flips).toEqual(new Set([1]));

    act(() => {
      result.current.close();
    });
    expect(result.current.visible).toBe(false);
    expect(result.current.flips).toEqual(new Set([1]));
  });

  it('reset() は反転を空にする（元に戻す）', async () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, 5));
    act(() => {
      result.current.toggleOpen();
    });
    await waitForTree();
    act(() => {
      result.current.toggle(1);
    });
    expect(result.current.flips.size).toBe(1);

    act(() => {
      result.current.reset();
    });
    expect(result.current.flips.size).toBe(0);
  });

  it('renderable:false のノードは toggle しても無視される', async () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, 5));
    act(() => {
      result.current.toggleOpen();
    });
    await waitForTree();

    act(() => {
      result.current.toggle(2); // 調整レイヤー（renderable:false）
    });
    expect(result.current.flips.size).toBe(0);
  });

  it('pendingIds は合成が確定するまでスピナー対象の id を含む', async () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, 5));
    act(() => {
      result.current.toggleOpen();
    });
    await waitForTree();

    act(() => {
      result.current.toggle(1);
    });
    expect(result.current.pendingIds).toEqual(new Set([1]));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(createdImages.length).toBe(1);

    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.pendingIds.size).toBe(0);
  });

  it('srcOverride は確定済みの合成画像 URL を返す（反転が空の間は null）', async () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, 5));
    act(() => {
      result.current.toggleOpen();
    });
    await waitForTree();
    expect(result.current.srcOverride).toBeNull();

    act(() => {
      result.current.toggle(1);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.srcOverride).toBe('composite://1/5/stampA/1');
  });

  it('setMode で表示モードを切り替えられる', () => {
    const { result } = renderHook(() => usePsdLayerPanel(1, 5));
    expect(result.current.mode).toBe('chips');

    act(() => {
      result.current.setMode('tree');
    });
    expect(result.current.mode).toBe('tree');
  });
});
