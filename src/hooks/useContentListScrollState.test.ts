import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { RefObject } from 'react';
import type { GridStateSnapshot } from 'react-virtuoso';

// navigationType はテストごとに切り替えるため vi.hoisted の可変ホルダ経由で参照する
const routerMock = vi.hoisted(() => ({ navigationType: 'POP' as 'POP' | 'PUSH' | 'REPLACE' }));
vi.mock('react-router-dom', () => ({
  useNavigationType: () => routerMock.navigationType
}));

import { useContentListScrollState } from './useContentListScrollState';
import {
  getCardVariantMemberId,
  setCardVariantMemberId,
  resetCardVariantStoreForTest
} from '../utils/cardVariantStore';

const SNAPSHOT: GridStateSnapshot = {
  gap: { column: 0, row: 0 },
  item: { width: 100, height: 100 },
  scrollTop: 777,
  viewport: { width: 800, height: 600 }
};

function makeScrollRef(): RefObject<HTMLElement | null> {
  const el = document.createElement('div');
  return { current: el };
}

beforeEach(() => {
  sessionStorage.clear();
  resetCardVariantStoreForTest();
  routerMock.navigationType = 'POP';
});

describe('useContentListScrollState: 復元条件', () => {
  it('POP かつ list 非空かつ storageKey ありなら保存済み state を restoreStateFrom に返す', () => {
    sessionStorage.setItem('grid-state:key-a', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => useContentListScrollState('key-a', 2, makeScrollRef()));
    expect(result.current.restoreStateFrom).toEqual(SNAPSHOT);
  });

  it('navigationType が PUSH なら保存済み state があっても restoreStateFrom は null', () => {
    routerMock.navigationType = 'PUSH';
    sessionStorage.setItem('grid-state:key-push', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => useContentListScrollState('key-push', 2, makeScrollRef()));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('navigationType が REPLACE でも restoreStateFrom は null', () => {
    routerMock.navigationType = 'REPLACE';
    sessionStorage.setItem('grid-state:key-replace', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() =>
      useContentListScrollState('key-replace', 2, makeScrollRef())
    );
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('list が空（リロード相当でキャッシュ無し）なら POP でも restoreStateFrom は null', () => {
    sessionStorage.setItem('grid-state:key-empty', JSON.stringify(SNAPSHOT));
    const { result } = renderHook(() => useContentListScrollState('key-empty', 0, makeScrollRef()));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('storageKey が無ければ POP でも restoreStateFrom は null', () => {
    const { result } = renderHook(() => useContentListScrollState(undefined, 2, makeScrollRef()));
    expect(result.current.restoreStateFrom).toBeNull();
  });

  it('壊れた sessionStorage 値は無視して null を返す', () => {
    sessionStorage.setItem('grid-state:key-broken', 'not json');
    const { result } = renderHook(() =>
      useContentListScrollState('key-broken', 2, makeScrollRef())
    );
    expect(result.current.restoreStateFrom).toBeNull();
  });
});

describe('useContentListScrollState: カードのバリアント表示位置の破棄', () => {
  it('POP かつ list 非空（復元条件を満たす）なら破棄しない', () => {
    setCardVariantMemberId(1, 20);
    renderHook(() => useContentListScrollState('key-variant', 2, makeScrollRef()));
    expect(getCardVariantMemberId(1)).toBe(20);
  });

  it('PUSH（復元しない）なら破棄する', () => {
    routerMock.navigationType = 'PUSH';
    setCardVariantMemberId(1, 20);
    renderHook(() => useContentListScrollState('key-variant', 2, makeScrollRef()));
    expect(getCardVariantMemberId(1)).toBeUndefined();
  });

  it('REPLACE（復元しない）なら破棄する', () => {
    routerMock.navigationType = 'REPLACE';
    setCardVariantMemberId(1, 20);
    renderHook(() => useContentListScrollState('key-variant', 2, makeScrollRef()));
    expect(getCardVariantMemberId(1)).toBeUndefined();
  });

  it('POP でも list が空（リロード相当）なら破棄する', () => {
    setCardVariantMemberId(1, 20);
    renderHook(() => useContentListScrollState('key-variant', 0, makeScrollRef()));
    expect(getCardVariantMemberId(1)).toBeUndefined();
  });
});

describe('useContentListScrollState: scrollTop の適用', () => {
  it('applyRestoredScrollTopIfNeeded を呼ぶと保存済み scrollTop を要素へ直接書き込む', () => {
    sessionStorage.setItem('grid-state:key-scroll', JSON.stringify(SNAPSHOT));
    const scrollRef = makeScrollRef();
    const { result } = renderHook(() => useContentListScrollState('key-scroll', 2, scrollRef));

    act(() => result.current.applyRestoredScrollTopIfNeeded());

    expect(scrollRef.current?.scrollTop).toBe(777);
  });

  it('復元対象が無ければ scrollTop を書き換えない', () => {
    const scrollRef = makeScrollRef();
    const { result } = renderHook(() => useContentListScrollState('key-none', 2, scrollRef));

    act(() => result.current.applyRestoredScrollTopIfNeeded());

    expect(scrollRef.current?.scrollTop).toBe(0);
  });

  it('2回目以降の呼び出しでは書き換えない（初回のみ適用）', () => {
    sessionStorage.setItem('grid-state:key-once', JSON.stringify(SNAPSHOT));
    const scrollRef = makeScrollRef();
    const { result } = renderHook(() => useContentListScrollState('key-once', 2, scrollRef));

    act(() => result.current.applyRestoredScrollTopIfNeeded());
    scrollRef.current!.scrollTop = 0; // 手動でユーザーがスクロールした状況を模す
    act(() => result.current.applyRestoredScrollTopIfNeeded());

    expect(scrollRef.current?.scrollTop).toBe(0);
  });
});

describe('useContentListScrollState: アンマウント時の保存', () => {
  it('onStateChanged で受け取った最新状態を、アンマウント時に storageKey 付きで保存する', () => {
    const { result, unmount } = renderHook(() =>
      useContentListScrollState('key-save', 2, makeScrollRef())
    );

    act(() => result.current.onStateChanged(SNAPSHOT));
    unmount();

    const saved = sessionStorage.getItem('grid-state:key-save');
    expect(saved).not.toBeNull();
    expect(JSON.parse(saved as string)).toEqual(SNAPSHOT);
  });

  it('storageKey が無ければ保存しない', () => {
    const { result, unmount } = renderHook(() =>
      useContentListScrollState(undefined, 2, makeScrollRef())
    );

    act(() => result.current.onStateChanged(SNAPSHOT));
    unmount();

    expect(sessionStorage.getItem('grid-state:undefined')).toBeNull();
  });

  it('一度も onStateChanged が呼ばれていなければ保存しない', () => {
    const { unmount } = renderHook(() =>
      useContentListScrollState('key-nosave', 2, makeScrollRef())
    );
    unmount();

    expect(sessionStorage.getItem('grid-state:key-nosave')).toBeNull();
  });
});
