import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { useAudioViewerOrchestrator } from './useAudioViewerOrchestrator';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../test-utils/mockAudioQueue';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { AudioQueueContextValue } from '../../contexts/PersistentAudioContext';

// useLoopRange（第12段配線）が audioRef.current へ addEventListener するため、
// 素のオブジェクトではなくイベント購読を受け付ける最小限のフェイクにする
function makeFakeAudioRef(currentTime: number): AudioQueueContextValue['audioRef'] {
  return {
    current: {
      currentTime,
      addEventListener: () => {},
      removeEventListener: () => {}
    } as unknown as HTMLAudioElement
  };
}

// useViewerExitGuard は「モーダル開いている」判定に渡る引数だけを検証したいのでモックする
// （それ以外の依存は実体のまま; 既存テストの多くは result.current.close の型しか見ていない）
const mockUseViewerExitGuard = vi.fn();
vi.mock('./useViewerExitGuard', () => ({
  useViewerExitGuard: (...args: unknown[]) => mockUseViewerExitGuard(...args)
}));

vi.mock('../../services/api', () => ({
  api: {
    getMomentAnnotations: vi.fn().mockResolvedValue([]),
    saveMomentAnnotation: vi.fn(),
    addBookmark: vi.fn(),
    updateBookmark: vi.fn(),
    deleteBookmark: vi.fn()
  }
}));

const content = createMockContentDetail({
  id: 7,
  title: 'アルバムA',
  contentTypeId: 'audio',
  thumbnailUrl: '/thumb/7.jpg',
  updatedAt: '2026-07-01T00:00:00.000Z',
  files: [
    { fileIndex: 0, fileName: '01.mp3', length: 180000, fileSize: null },
    { fileIndex: 1, fileName: '02.mp3', length: 200000, fileSize: null }
  ]
});

const withVariants = createMockContentDetail({
  ...content,
  variantGroup: [
    {
      id: 7,
      title: 'アルバムA',
      label: null,
      contentTypeId: 'audio',
      thumbnailUrl: null,
      isMain: true
    },
    {
      id: 8,
      title: 'アルバムA インスト版',
      label: null,
      contentTypeId: 'audio',
      thumbnailUrl: null,
      isMain: false
    }
  ]
});

function wrapperWith(queue = createMockAudioQueueValue(), initialPath = '/contents/7/view') {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={[initialPath]}>
        <MockAudioProviders queue={queue}>{children}</MockAudioProviders>
      </MemoryRouter>
    );
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseViewerExitGuard.mockReturnValue(vi.fn());
});

describe('useAudioViewerOrchestrator', () => {
  it('マウント時に作品トラックで playContent を呼ぶ（クエリ無し既定）', () => {
    const queue = createMockAudioQueueValue();
    renderHook(() => useAudioViewerOrchestrator(content), { wrapper: wrapperWith(queue) });
    expect(queue.playContent).toHaveBeenCalledTimes(1);
    const [items, opts] = vi.mocked(queue.playContent).mock.calls[0];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ contentId: 7, fileIndex: 0, fileName: '01.mp3' });
    expect(opts).toEqual({ fileIndex: 0, startAtMs: undefined, restart: false, seek: false });
  });

  it('?file=1&t=5000&restart=1 を playContent の引数に反映する', () => {
    const queue = createMockAudioQueueValue();
    renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(queue, '/contents/7/view?file=1&t=5000&restart=1')
    });
    const [, opts] = vi.mocked(queue.playContent).mock.calls[0];
    expect(opts).toEqual({ fileIndex: 1, startAtMs: 5000, restart: true, seek: false });
  });

  it('?t=5000&seek=1 を playContent の seek オプションに反映する（プログレスバー長押しシーク）', () => {
    const queue = createMockAudioQueueValue();
    renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(queue, '/contents/7/view?t=5000&seek=1')
    });
    const [, opts] = vi.mocked(queue.playContent).mock.calls[0];
    expect(opts).toEqual({ fileIndex: 0, startAtMs: 5000, restart: false, seek: true });
  });

  it('単一作品キューでは isMixed=false、混在キューでは true', () => {
    const single = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(7, 1)]
    });
    const { result: r1 } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(single)
    });
    expect(r1.current.isMixed).toBe(false);

    const mixed = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(8, 0)]
    });
    const { result: r2 } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(mixed)
    });
    expect(r2.current.isMixed).toBe(true);
  });

  it('close 関数を返す（ビューアー離脱ガード）', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(typeof result.current.close).toBe('function');
  });

  it('settingsOpen は既定 false、setSettingsOpen で true に切り替えられる（設定ダイアログの開閉状態）', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(result.current.settingsOpen).toBe(false);
    act(() => result.current.setSettingsOpen(true));
    expect(result.current.settingsOpen).toBe(true);
  });

  it('variantOpen は既定 false、setVariantOpen で true に切り替えられる', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(result.current.variantOpen).toBe(false);
    act(() => result.current.setVariantOpen(true));
    expect(result.current.variantOpen).toBe(true);
  });

  it('variantMembers は variantGroup を解決し、開いている作品を isActive にする', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(withVariants), {
      wrapper: wrapperWith()
    });
    expect(result.current.variantMembers).toHaveLength(2);
    expect(result.current.variantMembers[0]).toMatchObject({
      id: 7,
      displayLabel: 'main',
      isActive: true
    });
    expect(result.current.variantMembers[1]).toMatchObject({
      id: 8,
      displayLabel: 'variant1',
      isActive: false
    });
  });

  it('viewerTitle は本体タイトル・バリアントラベル・切替可否を返す', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(withVariants), {
      wrapper: wrapperWith()
    });
    expect(result.current.viewerTitle).toEqual({
      mainTitle: 'アルバムA',
      suffix: 'main',
      hasSwitcher: true
    });
  });

  it('バリアントが無ければ hasSwitcher=false（タイトルは非ボタン表示になる）', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(result.current.viewerTitle.hasSwitcher).toBe(false);
  });

  it('selectVariant 関数を返す（バリアント切替ナビゲーション）', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(typeof result.current.selectVariant).toBe('function');
  });

  it('moment.openInfo は audioRef.current.currentTime(秒) から startMs(ms) を作る', () => {
    const queue = createMockAudioQueueValue({
      audioRef: makeFakeAudioRef(5.0006)
    });
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(queue)
    });

    act(() => result.current.moment.openInfo());

    expect(result.current.moment.startMs).toBe(5001);
    expect(result.current.moment.infoOpen).toBe(true);
  });

  it('情報モーダルが開いている間は離脱ガードの「モーダル開いている」判定が true になる', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(mockUseViewerExitGuard.mock.calls.at(-1)?.[1]).toBe(false);

    act(() => result.current.moment.openInfo());

    expect(mockUseViewerExitGuard.mock.calls.at(-1)?.[1]).toBe(true);
  });

  it('currentFileIndex はキューの現在項目の fileIndex を返す（既定 0）', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 1)]
    });
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(queue)
    });
    expect(result.current.currentFileIndex).toBe(1);
  });

  it('jumpToBookmark はしおりのトラック位置へ seek:true 付きで playContent する', () => {
    const queue = createMockAudioQueueValue();
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(queue)
    });
    vi.mocked(queue.playContent).mockClear();

    act(() =>
      result.current.jumpToBookmark({
        id: 9,
        fileIndex: 1,
        positionStart: 12000,
        positionEnd: null,
        comment: null,
        createdAt: ''
      })
    );

    expect(queue.playContent).toHaveBeenCalledTimes(1);
    const [items, opts] = vi.mocked(queue.playContent).mock.calls[0];
    expect(items).toHaveLength(2);
    expect(opts).toEqual({ fileIndex: 1, startAtMs: 12000, seek: true });
  });

  it('loop（useLoopRange の戻り値）を返す', () => {
    const { result } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith()
    });
    expect(result.current.loop.range).toEqual({ phase: 'off', a: null, b: null, count: 0 });
    expect(typeof result.current.loop.toggle).toBe('function');
  });

  it('resetKey はトラック変更で変わる（＝ループが解除される）', () => {
    const queue = createMockAudioQueueValue({
      queue: [createMockAudioQueueItem(7, 0)],
      audioRef: makeFakeAudioRef(5)
    });
    const { result, rerender } = renderHook(() => useAudioViewerOrchestrator(content), {
      wrapper: wrapperWith(queue)
    });

    act(() => result.current.loop.toggle());
    expect(result.current.loop.range.phase).toBe('armed');

    // 同じ作品内で次のトラックへ進んだ想定（fileIndex が変わる → resetKey が変わる）
    queue.currentItem = createMockAudioQueueItem(7, 1);
    rerender();

    expect(result.current.loop.range.phase).toBe('off');
  });
});
