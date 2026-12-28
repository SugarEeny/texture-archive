import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewerState } from './useViewerState';
import { buildPageGroups } from './pageGrouping';
import type { ViewerSurfaceSettings } from '../../types/viewer';
import type { PageGroup } from './pageGrouping';

const defaultSettings: ViewerSurfaceSettings = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 0,
  pageMode: 'paged'
};

// テスト用グループビルダ
function makeGroups(
  layout: 'single' | 'spread',
  totalPages: number,
  widePages: number[] = []
): PageGroup[] {
  const metas = Array.from({ length: totalPages }, (_, i) => ({
    page: i + 1,
    isWide: widePages.includes(i + 1)
  }));
  return buildPageGroups(totalPages, metas, layout);
}

describe('useViewerState', () => {
  describe('初期状態', () => {
    it('initialPage が state.pageNumber になる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(5, 10, defaultSettings, groups));
      expect(result.current.state.pageNumber).toBe(5);
    });
    it('settings の direction が state に反映される', () => {
      const s = { ...defaultSettings, direction: 'rtl' } as ViewerSurfaceSettings;
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, s, groups));
      expect(result.current.state.direction).toBe('rtl');
    });
    it('isFullscreen の初期値は false', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      expect(result.current.state.isFullscreen).toBe(false);
    });
    it('spread + initialPage=3 (奇数) → group head の p2 にスナップ', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 10);
      const { result } = renderHook(() => useViewerState(3, 10, s, groups));
      expect(result.current.state.pageNumber).toBe(2);
    });
    it('spread + initialPage=1 → 1 のまま (表紙)', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 10);
      const { result } = renderHook(() => useViewerState(1, 10, s, groups));
      expect(result.current.state.pageNumber).toBe(1);
    });
  });

  describe('NEXT / PREV (wide なし)', () => {
    it('NEXT で次の group head へ (single)', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(3, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.pageNumber).toBe(4);
    });
    it('PREV で前の group head へ (single)', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(3, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'PREV' }));
      expect(result.current.state.pageNumber).toBe(2);
    });
    it('末尾グループで NEXT → 変化しない', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(10, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.pageNumber).toBe(10);
    });
    it('先頭グループで PREV → 変化しない', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'PREV' }));
      expect(result.current.state.pageNumber).toBe(1);
    });
    it('spread NEXT: [1] → [2,3] → [4,5] と進む', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 10);
      const { result } = renderHook(() => useViewerState(1, 10, s, groups));
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.pageNumber).toBe(2);
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.pageNumber).toBe(4);
    });
    it('spread PREV: p4 → p2 → p1', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 10);
      const { result } = renderHook(() => useViewerState(4, 10, s, groups));
      act(() => result.current.dispatch({ type: 'PREV' }));
      expect(result.current.state.pageNumber).toBe(2);
      act(() => result.current.dispatch({ type: 'PREV' }));
      expect(result.current.state.pageNumber).toBe(1);
    });
  });

  describe('NEXT / PREV (wide ページあり)', () => {
    // groups: [1], [2], [3], [4,5], [6,7], [8] (p3=wide, 8 pages)
    it('wide ページの前後でも group 単位でナビ (p2 → p3 wide → p4)', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 8, [3]);
      const { result } = renderHook(() => useViewerState(2, 8, s, groups));
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.pageNumber).toBe(3);
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.pageNumber).toBe(4);
    });
  });

  describe('GOTO', () => {
    it('GOTO で任意ページ (group head) に移動', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'GOTO', page: 7 }));
      expect(result.current.state.pageNumber).toBe(7);
    });
    it('GOTO で範囲外(0) → 先頭 group head にクランプ', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'GOTO', page: 0 }));
      expect(result.current.state.pageNumber).toBe(1);
    });
    it('GOTO で範囲外(11) → 末尾 group head にクランプ', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'GOTO', page: 11 }));
      expect(result.current.state.pageNumber).toBe(10);
    });
    it('spread GOTO(5) → group head の p4', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 10);
      const { result } = renderHook(() => useViewerState(2, 10, s, groups));
      act(() => result.current.dispatch({ type: 'GOTO', page: 5 }));
      expect(result.current.state.pageNumber).toBe(4);
    });
    it('spread GOTO(wide ページ) → そのページ (single group)', () => {
      const s = { ...defaultSettings, layout: 'spread' } as ViewerSurfaceSettings;
      const groups = makeGroups('spread', 8, [3]);
      const { result } = renderHook(() => useViewerState(1, 8, s, groups));
      act(() => result.current.dispatch({ type: 'GOTO', page: 3 }));
      expect(result.current.state.pageNumber).toBe(3);
    });
  });

  describe('SET_LAYOUT / SET_DIRECTION', () => {
    it('SET_LAYOUT で layout が切り替わる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'SET_LAYOUT', layout: 'spread' }));
      expect(result.current.state.layout).toBe('spread');
    });
    it('SET_DIRECTION で direction が切り替わる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'SET_DIRECTION', direction: 'rtl' }));
      expect(result.current.state.direction).toBe('rtl');
    });
    it('SET_DIRECTION で direction=ttb に設定できる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'SET_DIRECTION', direction: 'ttb' }));
      expect(result.current.state.direction).toBe('ttb');
    });
  });

  describe('SET_PAGE_MODE', () => {
    it('SET_PAGE_MODE で pageMode が切り替わる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'SET_PAGE_MODE', pageMode: 'scroll' }));
      expect(result.current.state.pageMode).toBe('scroll');
    });
    it('初期 pageMode は settings.pageMode から取得', () => {
      const s: ViewerSurfaceSettings = { ...defaultSettings, pageMode: 'scroll' };
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, s, groups));
      expect(result.current.state.pageMode).toBe('scroll');
    });
  });

  describe('enterEdge', () => {
    it('初期状態は top', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(3, 10, defaultSettings, groups));
      expect(result.current.state.enterEdge).toBe('top');
    });
    it('PREV で bottom になる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(3, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'PREV' }));
      expect(result.current.state.enterEdge).toBe('bottom');
    });
    it('NEXT で top になる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(3, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'PREV' }));
      act(() => result.current.dispatch({ type: 'NEXT' }));
      expect(result.current.state.enterEdge).toBe('top');
    });
    it('GOTO で top になる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(3, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'PREV' }));
      act(() => result.current.dispatch({ type: 'GOTO', page: 5 }));
      expect(result.current.state.enterEdge).toBe('top');
    });
  });

  describe('TOGGLE_FULLSCREEN', () => {
    it('TOGGLE_FULLSCREEN で isFullscreen が反転する', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'TOGGLE_FULLSCREEN' }));
      expect(result.current.state.isFullscreen).toBe(true);
      act(() => result.current.dispatch({ type: 'TOGGLE_FULLSCREEN' }));
      expect(result.current.state.isFullscreen).toBe(false);
    });
    it('SET_FULLSCREEN で直接指定できる', () => {
      const groups = makeGroups('single', 10);
      const { result } = renderHook(() => useViewerState(1, 10, defaultSettings, groups));
      act(() => result.current.dispatch({ type: 'SET_FULLSCREEN', value: true }));
      expect(result.current.state.isFullscreen).toBe(true);
    });
  });
});
