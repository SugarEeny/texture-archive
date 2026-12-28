import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

const handle = vi.hoisted(() => ({
  commitUnits: vi.fn(),
  addContentMs: vi.fn(),
  setPos: vi.fn()
}));
// 引数の型を付けておかないと mock.calls が空タプルになり、call[0] を読めない
const useViewSessionMock = vi.hoisted(() => vi.fn((_params: unknown) => handle));
// **実物の契約を再現する**: useViewSession は cleanup でアキュムレータを捨てる直前に
// onBeforeClose を呼ぶ。ここを省くと「閉じる時の取りこぼし」を検証できない
vi.mock('../useViewSession', async () => {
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

import {
  useDocumentViewSession,
  type UseDocumentViewSessionParams
} from './useDocumentViewSession';

// 30万字 / 1000ページ = 1ページ 300字。1ページの文字幅は全体平均で近似する（実装の JSDoc 参照）
const base: UseDocumentViewSessionParams = {
  contentId: 7,
  fileIndex: 0,
  restoreSettled: true,
  scrollMode: false,
  anchorOffset: 0,
  totalLength: 300_000,
  totalPages: 1_000,
  chunkIndex: 0,
  localPage: 0
};

const render = (params: Partial<UseDocumentViewSessionParams> = {}) =>
  renderHook(
    ({ p }: { p: Partial<UseDocumentViewSessionParams> }) =>
      useDocumentViewSession({ ...base, ...p }),
    { initialProps: { p: params } }
  );

beforeEach(() => {
  handle.commitUnits.mockReset();
  handle.setPos.mockReset();
  useViewSessionMock.mockClear();
});

describe('useDocumentViewSession', () => {
  it('文字単位のセッションとして開始する', () => {
    render();
    expect(useViewSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: 7, fileIndex: 0, unitKind: 'char', enabled: true })
    );
  });

  it('復元の再ピンが終わるまでセッションを始めない', () => {
    // フォント確定・復元ジャンプの前は位置が飛ぶので、その間の測定はまるごと除外する
    render({ restoreSettled: false });
    expect(useViewSessionMock).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  it('復元の再ピンが終わる前のページ移動は積まない', () => {
    const { rerender } = render({ restoreSettled: false });
    rerender({ p: { restoreSettled: false, localPage: 3, anchorOffset: 900 } });
    expect(handle.commitUnits).not.toHaveBeenCalled();
  });

  it('開いた時点の位置を startPos として渡し、読み進めても動かさない', () => {
    // startPos は useViewSession の effect 依存。動かすと1回の閲覧がセッション複数本に割れる
    const { rerender } = render({ anchorOffset: 1234 });
    rerender({ p: { anchorOffset: 5678, localPage: 4 } });

    for (const call of useViewSessionMock.mock.calls) {
      expect(call[0]).toMatchObject({ startPos: 1234 });
    }
  });

  it('ページを離れた時に、そのページの文字幅を積む', () => {
    const { rerender } = render();
    expect(handle.commitUnits).not.toHaveBeenCalled();

    rerender({ p: { localPage: 1, anchorOffset: 300 } });

    expect(handle.commitUnits).toHaveBeenCalledWith(300);
  });

  it('シークバーで大きく飛んでも1ページ分しか積まない', () => {
    // anchorOffset の差分で数えると 80% へのドラッグで 24万字が消費量に化ける
    const { rerender } = render();
    rerender({ p: { chunkIndex: 12, localPage: 800, anchorOffset: 240_000 } });

    expect(handle.commitUnits).toHaveBeenCalledTimes(1);
    expect(handle.commitUnits).toHaveBeenCalledWith(300);
  });

  it('前のページへ戻っても消費量は減らない', () => {
    const { rerender } = render({ localPage: 5, anchorOffset: 1500 });
    rerender({ p: { localPage: 4, anchorOffset: 1200 } });

    expect(handle.commitUnits).toHaveBeenCalledWith(300);
  });

  it('見開きは2ページ分を積む', () => {
    const { rerender } = render({ pagesPerTurn: 2 });
    rerender({ p: { pagesPerTurn: 2, localPage: 2, anchorOffset: 600 } });

    expect(handle.commitUnits).toHaveBeenCalledWith(600);
  });

  it('同じページのまま位置や総ページ数だけ更新されても積まない', () => {
    // 実測が進むと totalPages は動くが、読者は同じページを見ている
    const { rerender } = render();
    rerender({ p: { anchorOffset: 12, totalPages: 1_100 } });

    expect(handle.commitUnits).not.toHaveBeenCalled();
  });

  it('総ページ数が未確定の間は積まない', () => {
    // 1ページの文字幅が出せない（実測前）ため、数える根拠が無い
    const { rerender } = render({ totalPages: 0 });
    rerender({ p: { totalPages: 0, localPage: 1, anchorOffset: 300 } });

    expect(handle.commitUnits).not.toHaveBeenCalled();
  });

  it('現在位置をセッションへ伝える', () => {
    const { rerender } = render();
    rerender({ p: { localPage: 1, anchorOffset: 300 } });

    expect(handle.setPos).toHaveBeenLastCalledWith(300);
  });

  it('閉じる時に、最後に開いていたページを取りこぼさない', () => {
    const { unmount } = render();
    unmount();

    expect(handle.commitUnits).toHaveBeenCalledWith(300);
  });

  describe('連続スクロール', () => {
    const scroll = { ...base, scrollMode: true };
    const renderScroll = (params: Partial<UseDocumentViewSessionParams> = {}) =>
      renderHook(
        ({ p }: { p: Partial<UseDocumentViewSessionParams> }) =>
          useDocumentViewSession({ ...scroll, ...p }),
        { initialProps: { p: params } }
      );

    it('1画面ぶん読み進んだ時点でまとめて積む', () => {
      // ティックごとに確定すると滞在が常に 16ms 前後になり、全ての文字が
      // 「1秒未満」バケットに落ちて集計の読了閾値で消える
      const { rerender } = renderScroll();
      rerender({ p: { anchorOffset: 200 } });
      expect(handle.commitUnits).not.toHaveBeenCalled();

      rerender({ p: { anchorOffset: 400 } });
      expect(handle.commitUnits).toHaveBeenCalledWith(400);
    });

    it('1ティックの差分は1画面ぶん×2で頭打ちにする', () => {
      const { rerender } = renderScroll();
      rerender({ p: { anchorOffset: 240_000 } });

      expect(handle.commitUnits).toHaveBeenCalledTimes(1);
      expect(handle.commitUnits).toHaveBeenCalledWith(600);
    });

    it('戻り読み（負の差分）は積まない', () => {
      const { rerender } = renderScroll();
      rerender({ p: { anchorOffset: 1_000 } });
      handle.commitUnits.mockClear();
      rerender({ p: { anchorOffset: 200 } });

      expect(handle.commitUnits).not.toHaveBeenCalled();
    });

    it('閉じる時に1画面に満たない端数を取りこぼさない', () => {
      const { rerender, unmount } = renderScroll();
      rerender({ p: { anchorOffset: 200 } });
      unmount();

      expect(handle.commitUnits).toHaveBeenCalledWith(200);
    });
  });
});
