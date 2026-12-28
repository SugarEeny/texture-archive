import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOverlayNavigation } from './useOverlayNavigation';
import { resetImeGuardForTest } from '../utils/imeGuard';
import type { SearchSuggestions } from '../services/api';

const mockSuggestions: SearchSuggestions = {
  contents: [
    { id: 1, title: '作品A', thumbnailUrl: null, contentTypeId: 'manga' },
    { id: 2, title: '作品B', thumbnailUrl: null, contentTypeId: 'manga' }
  ],
  publishers: [{ id: 10, name: 'パブリッシャーX', iconPath: null }],
  creators: [{ id: 20, name: 'クリエイターY', iconPath: null }],
  series: [{ id: 30, name: 'シリーズZ' }]
};

const onContentClick = vi.fn();
const onPublisherClick = vi.fn();
const onCreatorClick = vi.fn();
const onSeriesClick = vi.fn();
const onClose = vi.fn();

const baseOptions = {
  suggestions: mockSuggestions,
  showOverlay: true,
  onContentClick,
  onPublisherClick,
  onCreatorClick,
  onSeriesClick,
  onClose
};

function fireKey(key: string) {
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

function fireComposition(type: 'compositionstart' | 'compositionend') {
  act(() => {
    document.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
  });
}

// IME ガードは document を監視するモジュールレベル状態を持つのでテスト間で持ち越さない
beforeEach(() => {
  resetImeGuardForTest();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useOverlayNavigation', () => {
  it('初期 activeIndex は -1', () => {
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    expect(result.current.activeIndex).toBe(-1);
  });

  it('ArrowDown で activeIndex が増加する (コンテンツグリッド→people)', () => {
    // contents=2, contentColumns=2 → row 0 = [index 0, index 1]
    // ArrowDown: -1 → 0 (row 0 の左)
    // ArrowDown: 0 → 2 (next=0+2=2 >= cc=2 → jump to cc=2=publishers[0])
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowDown');
    expect(result.current.activeIndex).toBe(0);
    fireKey('ArrowDown');
    expect(result.current.activeIndex).toBe(2);
  });

  it('ArrowDown で totalCount-1 を超えない', () => {
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    // totalCount = contents 2 + publishers 1 + creators 1 + series 1 = 5
    for (let i = 0; i < 10; i++) fireKey('ArrowDown');
    expect(result.current.activeIndex).toBe(4);
  });

  it('ArrowUp で activeIndex が減少する', () => {
    // down×2: -1 → 0 → 2 (publishers[0])
    // up: 2 >= cc=2 → Math.max(2-1, -1) = 1 (コンテンツグリッドの最後)
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowDown');
    fireKey('ArrowDown');
    fireKey('ArrowUp');
    expect(result.current.activeIndex).toBe(1);
  });

  it('ArrowUp で -1 より小さくならない', () => {
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowUp');
    expect(result.current.activeIndex).toBe(-1);
  });

  it('Enter で activeIndex が contents 範囲なら onContentClick が呼ばれ onClose も呼ばれる', () => {
    const localOnClose = vi.fn();
    const localOnContentClick = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onContentClick: localOnContentClick,
        onClose: localOnClose
      })
    );
    fireKey('ArrowDown'); // activeIndex = 0
    fireKey('Enter');
    expect(localOnContentClick).toHaveBeenCalledWith(mockSuggestions.contents[0]);
    expect(localOnClose).toHaveBeenCalled();
  });

  it('Enter で activeIndex が publishers 範囲なら onPublisherClick が呼ばれる', () => {
    const localOnPublisherClick = vi.fn();
    const localOnClose = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onPublisherClick: localOnPublisherClick,
        onClose: localOnClose
      })
    );
    // contents.length=2, contentColumns=2 → ArrowDown×2: -1→0→2 (cc=2=publishers[0])
    fireKey('ArrowDown');
    fireKey('ArrowDown');
    fireKey('Enter');
    expect(localOnPublisherClick).toHaveBeenCalledWith(mockSuggestions.publishers[0]);
    expect(localOnClose).toHaveBeenCalled();
  });

  it('Enter で activeIndex が creators 範囲なら onCreatorClick が呼ばれる', () => {
    const localOnCreatorClick = vi.fn();
    const localOnClose = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onCreatorClick: localOnCreatorClick,
        onClose: localOnClose
      })
    );
    // contents=2, publishers=1 なので index=3 が creators[0]
    // （-1 → 0 → 2 → 3。以前は末尾クランプ頼みだったが series 追加で末尾が動くため回数で指定）
    for (let i = 0; i < 3; i++) fireKey('ArrowDown');
    fireKey('Enter');
    expect(localOnCreatorClick).toHaveBeenCalledWith(mockSuggestions.creators[0]);
    expect(localOnClose).toHaveBeenCalled();
  });

  it('Enter で activeIndex が series 範囲なら onSeriesClick が呼ばれる', () => {
    const localOnSeriesClick = vi.fn();
    const localOnClose = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onSeriesClick: localOnSeriesClick,
        onClose: localOnClose
      })
    );
    // contents=2, publishers=1, creators=1 なので index=4 が series[0]
    for (let i = 0; i < 5; i++) fireKey('ArrowDown');
    fireKey('Enter');
    expect(localOnSeriesClick).toHaveBeenCalledWith(mockSuggestions.series[0]);
    expect(localOnClose).toHaveBeenCalled();
  });

  it('IME変換中のEnterキーでは onContentClick が呼ばれない', () => {
    const localOnClose = vi.fn();
    const localOnContentClick = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onContentClick: localOnContentClick,
        onClose: localOnClose
      })
    );
    fireKey('ArrowDown'); // activeIndex = 0
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
      );
    });
    expect(localOnContentClick).not.toHaveBeenCalled();
    expect(localOnClose).not.toHaveBeenCalled();
  });

  // 変換中の ↑↓ は IME の候補選択。サジェストのハイライトが一緒に動くと
  // 確定 Enter の意味が「検索送信」から「候補へ遷移」に化ける
  it('IME変換中の ArrowDown では activeIndex が動かない', () => {
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireComposition('compositionstart');
    fireKey('ArrowDown');
    expect(result.current.activeIndex).toBe(-1);
  });

  // Safari は compositionend を先に配ってから isComposing=false の Enter を配る
  it('Safari の変換確定 Enter（compositionend 直後）では候補へ遷移しない', () => {
    const localOnContentClick = vi.fn();
    const localOnClose = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onContentClick: localOnContentClick,
        onClose: localOnClose
      })
    );
    fireKey('ArrowDown'); // activeIndex = 0
    fireComposition('compositionstart');
    fireComposition('compositionend');
    fireKey('Enter');
    expect(localOnContentClick).not.toHaveBeenCalled();
    expect(localOnClose).not.toHaveBeenCalled();
  });

  it('Enter で activeIndex が -1 の場合は何も呼ばれない', () => {
    const localOnContentClick = vi.fn();
    const localOnClose = vi.fn();
    renderHook(() =>
      useOverlayNavigation({
        ...baseOptions,
        onContentClick: localOnContentClick,
        onClose: localOnClose
      })
    );
    fireKey('Enter');
    expect(localOnContentClick).not.toHaveBeenCalled();
    expect(localOnClose).not.toHaveBeenCalled();
  });

  it('Escape で onClose が呼ばれる', () => {
    const localOnClose = vi.fn();
    renderHook(() => useOverlayNavigation({ ...baseOptions, onClose: localOnClose }));
    fireKey('Escape');
    expect(localOnClose).toHaveBeenCalled();
  });

  it('ArrowRight でグリッド内の右項目に移動する', () => {
    // contents=2, contentColumns=2 → row 0 = [index 0, index 1]
    // index 0 → ArrowRight → index 1 (同行)
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowDown'); // → 0
    fireKey('ArrowRight'); // → 1
    expect(result.current.activeIndex).toBe(1);
  });

  it('ArrowLeft でグリッド内の左項目に移動する', () => {
    // index 1 → ArrowLeft → index 0 (同行)
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowDown'); // → 0
    fireKey('ArrowRight'); // → 1
    fireKey('ArrowLeft'); // → 0
    expect(result.current.activeIndex).toBe(0);
  });

  it('ArrowRight で行末では移動しない', () => {
    // contents=2, contentColumns=2 → row 0 の右端は index 1
    // index 1 → ArrowRight → 行末なので移動しない (stay 1)
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowDown'); // → 0
    fireKey('ArrowRight'); // → 1 (行末)
    fireKey('ArrowRight'); // → 1 (移動しない)
    expect(result.current.activeIndex).toBe(1);
  });

  it('ArrowLeft で行頭では移動しない', () => {
    // index 0 → ArrowLeft → 行頭なので移動しない (stay 0)
    const { result } = renderHook(() => useOverlayNavigation(baseOptions));
    fireKey('ArrowDown'); // → 0
    fireKey('ArrowLeft'); // 行頭なので移動しない
    expect(result.current.activeIndex).toBe(0);
  });

  it('ArrowDown でコンテンツグリッドの次行に移動する (+contentColumns)', () => {
    // contents=4件, contentColumns=2 で: row 0 = [0,1], row 1 = [2,3]
    // index 0 → ArrowDown → 2 (次行の同列)
    const manySuggestions = {
      ...mockSuggestions,
      contents: [
        { id: 1, title: '作品A', thumbnailUrl: null, contentTypeId: 'manga' },
        { id: 2, title: '作品B', thumbnailUrl: null, contentTypeId: 'manga' },
        { id: 3, title: '作品C', thumbnailUrl: null, contentTypeId: 'manga' },
        { id: 4, title: '作品D', thumbnailUrl: null, contentTypeId: 'manga' }
      ]
    };
    const { result } = renderHook(() =>
      useOverlayNavigation({ ...baseOptions, suggestions: manySuggestions })
    );
    fireKey('ArrowDown'); // → 0
    fireKey('ArrowDown'); // → 2 (0+contentColumns=2)
    expect(result.current.activeIndex).toBe(2);
  });

  it('showOverlay が false のとき activeIndex が -1 にリセットされる', () => {
    const { result, rerender } = renderHook(
      ({ showOverlay }) => useOverlayNavigation({ ...baseOptions, showOverlay }),
      { initialProps: { showOverlay: true } }
    );
    fireKey('ArrowDown');
    expect(result.current.activeIndex).toBe(0);
    rerender({ showOverlay: false });
    expect(result.current.activeIndex).toBe(-1);
  });

  it('showOverlay が false のとき Escape で onClose が呼ばれない', () => {
    const localOnClose = vi.fn();
    renderHook(() =>
      useOverlayNavigation({ ...baseOptions, onClose: localOnClose, showOverlay: false })
    );
    fireKey('Escape');
    expect(localOnClose).not.toHaveBeenCalled();
  });

  it('suggestions が変わると activeIndex が -1 にリセットされる', () => {
    const { result, rerender } = renderHook(
      ({ suggestions }) => useOverlayNavigation({ ...baseOptions, suggestions }),
      { initialProps: { suggestions: mockSuggestions } }
    );
    fireKey('ArrowDown');
    expect(result.current.activeIndex).toBe(0);
    const newSuggestions = { ...mockSuggestions, contents: [] };
    rerender({ suggestions: newSuggestions });
    expect(result.current.activeIndex).toBe(-1);
  });
});
