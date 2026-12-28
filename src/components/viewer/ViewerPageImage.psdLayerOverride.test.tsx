/**
 * 統合テスト: psd レイヤーパネルでピルを押すと、デバウンスと decode の後に
 * ページ画像（ViewerPageImage）の src が合成画像の URL へ差し替わることを確かめる。
 * `usePsdLayerPanel`（対象ページのレイヤー状態）→ `createViewerPageSource`（override）→
 * `ViewerPageImage`（実際に描画される <img>）という、手順18で配線した3層を実物のまま繋ぐ
 * （`ContentsReadPage` 全体は router・多数の非同期取得を伴い過大なため、直接関係する3層に絞る）。
 */
import { useMemo } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ViewerPageSourceContext } from '../../contexts/ViewerPageSourceContext';
import { ViewerPageImage } from './ViewerPageImage';
import { usePsdLayerPanel } from '../../hooks/viewer/usePsdLayerPanel';
import { createViewerPageSource } from '../../hooks/viewer/viewerPageSource';
import { api } from '../../services/api';
import type { ViewerPageCandidateFile } from '../../utils/viewerPageFile';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: vi.fn((id: number, n: number) => `/api/contents/${id}/page/${n}`),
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

const files: ViewerPageCandidateFile[] = [{ fileIndex: 0, fileName: 'p1.psd', fileSize: 100 }];

/** usePsdLayerPanel → createViewerPageSource(override) → ViewerPageImage を実物のまま繋ぐ */
function Harness({ contentId, page }: { contentId: number; page: number }) {
  const psdLayers = usePsdLayerPanel(contentId, page);
  const pageSource = useMemo(
    () =>
      createViewerPageSource({
        contentId,
        files,
        contentTypeId: 'image',
        reveal: () => {},
        hidden: new Set(),
        naturalSizes: new Map(),
        overridePage: page,
        overrideSrc: psdLayers.srcOverride
      }),
    [contentId, page, psdLayers.srcOverride]
  );

  return (
    <ViewerPageSourceContext.Provider value={pageSource}>
      <ViewerPageImage contentId={contentId} page={page} alt='ページ 1' imgRef={() => undefined} />
      <button type='button' onClick={psdLayers.toggleOpen}>
        パネルを開く
      </button>
      {psdLayers.tree.data?.layers.map((l) => (
        <button key={l.id} type='button' onClick={() => psdLayers.toggle(l.id)}>
          {l.name}
        </button>
      ))}
    </ViewerPageSourceContext.Provider>
  );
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

describe('psd レイヤーのピルを押すと合成画像へ差し替わる', () => {
  it('デバウンス（木400ms・合成150ms）と decode の後、img の src が合成の URL に変わる', async () => {
    vi.mocked(api.getPsdLayers).mockResolvedValue({
      stamp: 'stampA',
      nodeCount: 1,
      thumbs: { columns: 1 },
      layers: [
        {
          id: 1,
          name: 'レイヤーA',
          kind: 'layer',
          visible: true,
          renderable: true,
          clipped: false,
          thumb: 0
        }
      ]
    });
    vi.mocked(api.getPsdLayerCompositeUrl).mockReturnValue(
      '/api/contents/1/page/1/layers/composite?f=AQ&v=stampA'
    );

    render(<Harness contentId={1} page={1} />);

    const original = screen.getByAltText('ページ 1') as HTMLImageElement;
    expect(original.src).toContain('/api/contents/1/page/1');
    expect(original.src).not.toContain('composite');

    // レイヤーパネルを開く → 木の取得（400ms 滞在）
    fireEvent.click(screen.getByRole('button', { name: 'パネルを開く' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    // ピルを押す → 合成の読み込み（150ms デバウンス）
    fireEvent.click(screen.getByRole('button', { name: 'レイヤーA' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(createdImages).toHaveLength(1);

    // decode() が完了する
    await act(async () => {
      createdImages[0].resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const updated = screen.getByAltText('ページ 1') as HTMLImageElement;
    expect(updated.src).toContain('/api/contents/1/page/1/layers/composite');
  });
});
