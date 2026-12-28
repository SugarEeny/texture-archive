import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { PageGroup } from './pageGrouping';

const handle = vi.hoisted(() => ({
  commitUnits: vi.fn(),
  addContentMs: vi.fn(),
  setPos: vi.fn()
}));
const useViewSessionMock = vi.hoisted(() => vi.fn((_params: unknown) => handle));
// **実物の契約を再現する**: useViewSession は cleanup でアキュムレータを捨てる直前に
// onBeforeClose を呼ぶ。ここを省くと「閉じる時の取りこぼし」を検証できない
vi.mock('./useViewSession', async () => {
  const { useEffect, useRef } = await import('react');
  return {
    useViewSession: (params: { onBeforeClose?: () => void }) => {
      const latest = useRef(params);
      latest.current = params;
      useEffect(() => () => latest.current.onBeforeClose?.(), []);
      return useViewSessionMock(params);
    }
  };
});

import { usePageViewSession } from './usePageViewSession';

const single = (page: number): PageGroup => ({ kind: 'single', page });
const pair = (right: number, left: number): PageGroup => ({ kind: 'pair', right, left });

beforeEach(() => {
  handle.commitUnits.mockReset();
  handle.setPos.mockReset();
  useViewSessionMock.mockClear();
});

describe('usePageViewSession', () => {
  it('ページ単位のセッションとして開始する', () => {
    renderHook(() => usePageViewSession({ contentId: 3, currentGroup: single(1) }));
    expect(useViewSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: 3, unitKind: 'page' })
    );
  });

  it('ページを離れた時に、離れたページの枚数を積む', () => {
    const { rerender } = renderHook(
      ({ g }: { g: PageGroup }) => usePageViewSession({ contentId: 3, currentGroup: g }),
      { initialProps: { g: single(1) } }
    );
    expect(handle.commitUnits).not.toHaveBeenCalled();

    rerender({ g: pair(2, 3) });

    // 1ページ目を見終えた時点で1枚ぶん
    expect(handle.commitUnits).toHaveBeenCalledWith(1);
  });

  it('見開きは2枚として数える', () => {
    const { rerender } = renderHook(
      ({ g }: { g: PageGroup }) => usePageViewSession({ contentId: 3, currentGroup: g }),
      { initialProps: { g: pair(2, 3) } }
    );
    rerender({ g: pair(4, 5) });

    expect(handle.commitUnits).toHaveBeenCalledWith(2);
  });

  it('読み返したページは二重に数えない', () => {
    // 往復してめくると同じページが何度も積まれ、「読んだ枚数」が実際の倍以上になる
    const { rerender } = renderHook(
      ({ g }: { g: PageGroup }) => usePageViewSession({ contentId: 3, currentGroup: g }),
      { initialProps: { g: single(1) } }
    );
    rerender({ g: single(2) }); // 1 を確定
    rerender({ g: single(1) }); // 2 を確定
    handle.commitUnits.mockClear();
    rerender({ g: single(2) }); // 1 は既読なので積まない

    expect(handle.commitUnits).not.toHaveBeenCalled();
  });

  it('同じグループのまま再レンダリングしても積まない', () => {
    // ページメタの非同期到着などで groups が作り直されても、位置が同じなら消費していない
    const g = single(1);
    const { rerender } = renderHook(
      ({ group }: { group: PageGroup }) =>
        usePageViewSession({ contentId: 3, currentGroup: group }),
      { initialProps: { group: g } }
    );
    rerender({ group: { ...g } });

    expect(handle.commitUnits).not.toHaveBeenCalled();
  });

  it('閉じる時に、最後に見ていたページを取りこぼさない', () => {
    const { unmount } = renderHook(() =>
      usePageViewSession({ contentId: 3, currentGroup: pair(4, 5) })
    );
    unmount();

    expect(handle.commitUnits).toHaveBeenCalledWith(2);
  });

  it('現在位置をセッションへ伝える', () => {
    renderHook(() => usePageViewSession({ contentId: 3, currentGroup: pair(4, 5) }));
    // 見開きの先頭ページを位置とする（groupHead と同じ規則）
    expect(handle.setPos).toHaveBeenCalledWith(4);
  });

  it('作品が変わったら既読の記憶をやり直す', () => {
    const { rerender } = renderHook(
      ({ id }: { id: number }) => usePageViewSession({ contentId: id, currentGroup: single(1) }),
      { initialProps: { id: 3 } }
    );
    rerender({ id: 4 });
    handle.commitUnits.mockClear();

    // 別の作品の1ページ目は当然まだ読んでいない
    rerender({ id: 4 });
    expect(handle.commitUnits).not.toHaveBeenCalled();
  });

  describe('未表示の psd ページ（hidden）', () => {
    it('表示せずに離れたページは数えない', () => {
      const { rerender } = renderHook(
        ({ g, hidden }: { g: PageGroup; hidden: ReadonlySet<number> }) =>
          usePageViewSession({ contentId: 3, currentGroup: g, hidden }),
        { initialProps: { g: single(1), hidden: new Set([1]) } }
      );
      rerender({ g: single(2), hidden: new Set([1]) });
      expect(handle.commitUnits).not.toHaveBeenCalled();
    });

    it('表示した（hidden から外れた）後に離れると数える', () => {
      const { rerender } = renderHook(
        ({ g, hidden }: { g: PageGroup; hidden: ReadonlySet<number> }) =>
          usePageViewSession({ contentId: 3, currentGroup: g, hidden }),
        { initialProps: { g: single(1), hidden: new Set([1]) } }
      );
      // 表示した（reveal）。同じグループのままなので、まだ確定はしない
      rerender({ g: single(1), hidden: new Set() });
      expect(handle.commitUnits).not.toHaveBeenCalled();

      rerender({ g: single(2), hidden: new Set() });
      expect(handle.commitUnits).toHaveBeenCalledWith(1);
    });
  });
});
