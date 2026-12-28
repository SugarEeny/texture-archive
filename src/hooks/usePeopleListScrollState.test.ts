import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { GridStateSnapshot } from 'react-virtuoso';

// navigationType はテストごとに切り替えるため vi.hoisted の可変ホルダ経由で参照する
const routerMock = vi.hoisted(() => ({ navigationType: 'POP' as 'POP' | 'PUSH' | 'REPLACE' }));
vi.mock('react-router-dom', () => ({
  useNavigationType: () => routerMock.navigationType
}));

import { usePeopleListScrollState, gridSnapshotToItemIndex } from './usePeopleListScrollState';

const SNAPSHOT: GridStateSnapshot = {
  gap: { column: 0, row: 0 },
  item: { width: 100, height: 100 },
  scrollTop: 777,
  viewport: { width: 800, height: 600 }
};

// jsdom はレイアウトを持たず scrollTop の代入が効かないため、書き込める要素を用意する。
// scrollHeight / clientHeight は 0 のままなので、実装側のクランプは働かない（＝素通し）
function makeScroller() {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollTop', { value: 0, writable: true, configurable: true });
  return el;
}

/**
 * scrollTop への書き込みを黙って無視する要素。iOS WebKit がスワイプバック遷移中に
 * 非可視・生成直後の要素へのスクロール操作を落とす状況を模す
 */
function makeDeadScroller() {
  const el = document.createElement('div');
  Object.defineProperty(el, 'scrollTop', { get: () => 0, set: () => {}, configurable: true });
  return el;
}

/** 最初の failTimes 回だけ書き込みを落とし、その後は受け付ける要素 */
function makeLateScroller(failTimes: number) {
  const el = document.createElement('div');
  let value = 0;
  let remaining = failTimes;
  Object.defineProperty(el, 'scrollTop', {
    get: () => value,
    set: (v: number) => {
      if (remaining > 0) remaining--;
      else value = v;
    },
    configurable: true
  });
  return el;
}

/** ブラウザ同様に scrollTop を最大スクロール量へクランプする要素 */
function makeClampedScroller(scrollHeight: number, clientHeight: number) {
  const el = document.createElement('div');
  const max = Math.max(0, scrollHeight - clientHeight);
  let value = 0;
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
  Object.defineProperty(el, 'scrollTop', {
    get: () => value,
    set: (v: number) => {
      value = Math.min(Math.max(0, v), max);
    },
    configurable: true
  });
  return el;
}

// リトライは requestAnimationFrame で回るため、テストから 1 フレームずつ進められるよう差し替える
let rafCallbacks = new Map<number, FrameRequestCallback>();
let nextRafId = 1;
function flushFrame() {
  const pending = [...rafCallbacks.values()];
  rafCallbacks.clear();
  for (const cb of pending) cb(0);
}

beforeEach(() => {
  sessionStorage.clear();
  routerMock.navigationType = 'POP';
  rafCallbacks = new Map();
  nextRafId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafCallbacks.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafCallbacks.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('usePeopleListScrollState: 復元条件', () => {
  it('POP かつ storageKey ありなら、表示形式付きキーの保存済み state を restoreStateFrom に返す', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(result.current.restoreStateFrom).toEqual(SNAPSHOT);
  });

  it('表示形式が違うキーの保存値は読まない', () => {
    sessionStorage.setItem('grid-state:people:creator:card', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('navigationType が PUSH なら保存済み state があっても null', () => {
    routerMock.navigationType = 'PUSH';
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('navigationType が REPLACE でも null', () => {
    routerMock.navigationType = 'REPLACE';
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('storageKey が undefined（絞り込み中・ソート中）なら null', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState(undefined, 'list'));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('保存値が壊れていても例外にならず null を返す', () => {
    sessionStorage.setItem('grid-state:people:creator:list', '{壊れたJSON');
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('復元が確定した後は同じ表示形式でも restoreStateFrom は null（古い state の再適用を防ぐ）', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result, rerender } = renderHook(() =>
      usePeopleListScrollState('people:creator', 'list')
    );
    expect(result.current.restoreStateFrom).toEqual(SNAPSHOT);
    act(() => result.current.applyRestoredScrollTop(makeScroller()));
    for (let i = 0; i < 6; i++) act(() => flushFrame()); // 位置が安定して復元確定するまで進める
    rerender();
    expect(result.current.restoreStateFrom).toBeNull();
  });
});

describe('usePeopleListScrollState: scrollTop の直接適用', () => {
  it('保存済み state の scrollTop をスクロール要素へ書き込む', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    const scroller = makeScroller();
    act(() => result.current.applyRestoredScrollTop(scroller));
    expect(scroller.scrollTop).toBe(777);
  });

  it('復元に成功した後は書き込まない（表示形式の切替後は古い位置へ戻さない）', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    act(() => result.current.applyRestoredScrollTop(makeScroller()));

    const second = makeScroller();
    act(() => result.current.applyRestoredScrollTop(second));
    expect(second.scrollTop).toBe(0);
  });

  it('復元条件を満たさない（PUSH）ときは書き込まない', () => {
    routerMock.navigationType = 'PUSH';
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    const scroller = makeScroller();
    act(() => result.current.applyRestoredScrollTop(scroller));
    expect(scroller.scrollTop).toBe(0);
  });

  it('スクロール要素がまだ無いときは復元済みにせず、次の呼び出しで適用する', () => {
    // Virtuoso は初回の readyStateChanged の時点でまだ scrollerRef を渡していないことがある
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(() => act(() => result.current.applyRestoredScrollTop(null))).not.toThrow();

    const scroller = makeScroller();
    act(() => result.current.applyRestoredScrollTop(scroller));
    expect(scroller.scrollTop).toBe(777);
  });
});

// iOS PWA の端スワイプ戻りでは、書き込んだ scrollTop が黙って無視される／0 にクランプされる
// ことがある。一度きりの書き込みでは復元機会を失うため、書き込み後に読み戻して検証する
describe('usePeopleListScrollState: 書き込みの検証とリトライ', () => {
  function renderWithSaved() {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    return renderHook(() => usePeopleListScrollState('people:creator', 'list'));
  }

  it('書き込みが効かなかったら復元済みにせず、次フレームで再試行する', () => {
    const { result, rerender } = renderWithSaved();
    const scroller = makeLateScroller(2);

    act(() => result.current.applyRestoredScrollTop(scroller));
    expect(scroller.scrollTop).toBe(0);
    rerender();
    expect(result.current.restoreStateFrom).toEqual(SNAPSHOT); // まだ復元済みにしていない

    act(() => flushFrame());
    expect(scroller.scrollTop).toBe(0);
    act(() => flushFrame());
    expect(scroller.scrollTop).toBe(777);
  });

  // Virtuoso 自身が initialTopMostItemIndex への初期スクロールを後から実行し、こちらの
  // 書き込みを行頭へ上書きしてしまうため、書けた後もしばらく位置を守り続ける必要がある
  it('書けた後に別の位置へ上書きされても取り返す', () => {
    const { result } = renderWithSaved();
    const scroller = makeScroller();
    act(() => result.current.applyRestoredScrollTop(scroller));
    expect(scroller.scrollTop).toBe(777);

    scroller.scrollTop = 220; // Virtuoso による行頭への上書きを模す
    act(() => flushFrame());
    expect(scroller.scrollTop).toBe(777);
  });

  it('無修正のフレームが続いたらリトライを止める', () => {
    const { result } = renderWithSaved();
    const scroller = makeScroller();
    act(() => result.current.applyRestoredScrollTop(scroller));
    for (let i = 0; i < 6; i++) act(() => flushFrame());

    scroller.scrollTop = 10;
    act(() => flushFrame());
    expect(scroller.scrollTop).toBe(10); // もう干渉しない
  });

  it('いつまでも効かない場合は上限フレームで打ち切る', () => {
    const { result, rerender } = renderWithSaved();
    act(() => result.current.applyRestoredScrollTop(makeDeadScroller()));
    for (let i = 0; i < 45; i++) act(() => flushFrame());
    rerender();
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('ユーザーが自分でスクロールし始めたら復元を諦める', () => {
    const { result, rerender } = renderWithSaved();
    const scroller = makeLateScroller(99);
    act(() => result.current.applyRestoredScrollTop(scroller));
    act(() => scroller.dispatchEvent(new Event('touchstart')));
    rerender();
    expect(result.current.restoreStateFrom).toBeNull();

    act(() => flushFrame());
    expect(scroller.scrollTop).toBe(0);
  });

  it('保存値が最大スクロール量を超える場合はクランプ後の値で成功とみなす', () => {
    const { result, rerender } = renderWithSaved();
    const scroller = makeClampedScroller(500, 100); // 最大 400 < 保存値 777
    act(() => result.current.applyRestoredScrollTop(scroller));
    expect(scroller.scrollTop).toBe(400);

    // 届かない 777 を追い続けず、クランプ後の値のまま安定して打ち切る
    for (let i = 0; i < 6; i++) act(() => flushFrame());
    rerender();
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('アンマウントすると保留中のリトライを止める', () => {
    const { result, unmount } = renderWithSaved();
    const scroller = makeLateScroller(99);
    act(() => result.current.applyRestoredScrollTop(scroller));
    unmount();
    act(() => flushFrame());
    expect(scroller.scrollTop).toBe(0);
    expect(rafCallbacks.size).toBe(0);
  });
});

describe('usePeopleListScrollState: 保存', () => {
  it('onStateChanged 後にアンマウントすると grid-state:<key>:<mode> へ保存される', () => {
    const { result, unmount } = renderHook(() =>
      usePeopleListScrollState('people:creator', 'card')
    );
    act(() => result.current.onStateChanged(SNAPSHOT));
    unmount();
    const saved = sessionStorage.getItem('grid-state:people:creator:card');
    expect(JSON.parse(saved as string)).toMatchObject({ scrollTop: 777 });
  });

  it('pagehide でも保存される（リロード / タブクローズではクリーンアップが走らないため）', () => {
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    act(() => result.current.onStateChanged(SNAPSHOT));
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    const saved = sessionStorage.getItem('grid-state:people:creator:list');
    expect(JSON.parse(saved as string)).toMatchObject({ scrollTop: 777 });
  });

  it('storageKey が undefined なら保存しない', () => {
    const { result, unmount } = renderHook(() => usePeopleListScrollState(undefined, 'list'));
    act(() => result.current.onStateChanged(SNAPSHOT));
    unmount();
    expect(sessionStorage.length).toBe(0);
  });

  it('onStateChanged が一度も呼ばれていなければ保存しない', () => {
    const { unmount } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    unmount();
    expect(sessionStorage.getItem('grid-state:people:creator:list')).toBeNull();
  });
});

describe('usePeopleListScrollState: 表示形式切替のアンカー', () => {
  it('保存済み state が無ければ初期値は 0（先頭）', () => {
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    expect(result.current.initialTopMostItemIndex).toBe(0);
  });

  // scrollTop の直接書き込みが効かない環境でも Virtuoso 自身が正しい行付近から始まるよう、
  // 保存済みスナップショットから index を逆算して initialTopMostItemIndex に載せる
  it('保存済み state があれば逆算した index を initialTopMostItemIndex にする', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => usePeopleListScrollState('people:creator', 'list'));
    // 8列 × floor(777 / 100)=7行目 → 56
    expect(result.current.initialTopMostItemIndex).toBe(56);
  });

  it('onRangeChanged で渡した startIndex が initialTopMostItemIndex に反映される', () => {
    const { result, rerender } = renderHook(() =>
      usePeopleListScrollState('people:creator', 'list')
    );
    act(() => result.current.onRangeChanged({ startIndex: 12, endIndex: 20 }));
    rerender();
    expect(result.current.initialTopMostItemIndex).toBe(12);
  });

  it('onRangeChanged が来た後は保存済み state より実際の範囲を優先する（先頭でも 0 のまま）', () => {
    sessionStorage.setItem('grid-state:people:creator:list', JSON.stringify(SNAPSHOT));
    const { result, rerender } = renderHook(() =>
      usePeopleListScrollState('people:creator', 'list')
    );
    act(() => result.current.onRangeChanged({ startIndex: 0, endIndex: 8 }));
    rerender();
    expect(result.current.initialTopMostItemIndex).toBe(0);
  });
});

describe('gridSnapshotToItemIndex', () => {
  const snapshot = (over: Partial<GridStateSnapshot>): GridStateSnapshot => ({
    ...SNAPSHOT,
    ...over
  });

  it('1列レイアウトでは行番号がそのまま index になる', () => {
    const s = snapshot({ viewport: { width: 100, height: 600 }, scrollTop: 250 });
    expect(gridSnapshotToItemIndex(s)).toBe(2);
  });

  it('多列レイアウトでは 行番号 × 列数 になる', () => {
    // 800 / 100 = 8列、floor(250/100) = 2行目 → 16
    expect(gridSnapshotToItemIndex(snapshot({ scrollTop: 250 }))).toBe(16);
  });

  it('gap を列数・行高に含める', () => {
    // 列数 = floor((800+16)/(100+16)) = 7、行 = floor(250/(100+16)) = 2 → 14
    const s = snapshot({ gap: { column: 16, row: 16 }, scrollTop: 250 });
    expect(gridSnapshotToItemIndex(s)).toBe(14);
  });

  it('scrollTop が 0 なら 0', () => {
    expect(gridSnapshotToItemIndex(snapshot({ scrollTop: 0 }))).toBe(0);
  });

  it('item の寸法が未計測（0）なら 0 にフォールバックする', () => {
    expect(gridSnapshotToItemIndex(snapshot({ item: { width: 0, height: 0 } }))).toBe(0);
  });

  it('viewport の幅が未計測（0）なら 0 にフォールバックする', () => {
    expect(gridSnapshotToItemIndex(snapshot({ viewport: { width: 0, height: 0 } }))).toBe(0);
  });
});
