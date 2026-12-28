import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import React from 'react';
import { useSyncPageQuery } from './useSyncPageQuery';

function wrapper(initialEntries: string[]) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(MemoryRouter, { initialEntries }, children);
  };
}

function useHelper(page: number) {
  const [searchParams] = useSearchParams();
  useSyncPageQuery(page);
  return searchParams.toString();
}

/** URL 側を外から書き換えられるようにした版（着地補正との競合を再現する） */
function useHelperWithSetter(page: number) {
  const [searchParams, setSearchParams] = useSearchParams();
  useSyncPageQuery(page);
  return { params: searchParams.toString(), setSearchParams };
}

function useHelperFor(page: number, contentId: number) {
  const [searchParams] = useSearchParams();
  useSyncPageQuery(page, contentId);
  return searchParams.toString();
}

describe('useSyncPageQuery', () => {
  // 別バリアントへ ?page=N 付きで遷移した直後、旧ビューアーの effect が新 URL を上書きしない
  it('URL のパスが自分の作品でない間は書かない', () => {
    const { result } = renderHook(() => useHelperFor(5, 1), {
      wrapper: wrapper(['/contents/2/view?page=9'])
    });
    expect(result.current).toBe('page=9');
  });

  it('URL のパスが自分の作品なら contentId を渡しても書く', () => {
    const { result } = renderHook(() => useHelperFor(5, 1), {
      wrapper: wrapper(['/contents/1/view'])
    });
    expect(result.current).toBe('page=5');
  });

  it('page=1 のとき page クエリを追加しない', () => {
    const { result } = renderHook(() => useHelper(1), {
      wrapper: wrapper(['/contents/1/view'])
    });
    expect(result.current).toBe('');
  });

  it('page=5 のとき ?page=5 を設定する', () => {
    const { result } = renderHook(() => useHelper(5), {
      wrapper: wrapper(['/contents/1/view'])
    });
    expect(result.current).toBe('page=5');
  });

  it('page が 1 に戻ったとき page クエリを削除する', () => {
    const { result, rerender } = renderHook(({ page }) => useHelper(page), {
      initialProps: { page: 5 },
      wrapper: wrapper(['/contents/1/view'])
    });
    expect(result.current).toBe('page=5');
    rerender({ page: 1 });
    expect(result.current).toBe('');
  });

  it('他のクエリパラメータが共存していても保持される', () => {
    const { result } = renderHook(() => useHelper(3), {
      wrapper: wrapper(['/contents/1/view?foo=bar'])
    });
    const params = new URLSearchParams(result.current);
    expect(params.get('page')).toBe('3');
    expect(params.get('foo')).toBe('bar');
  });

  it('page=1 のとき他のクエリパラメータは保持される', () => {
    const { result } = renderHook(() => useHelper(1), {
      wrapper: wrapper(['/contents/1/view?foo=bar'])
    });
    const params = new URLSearchParams(result.current);
    expect(params.get('page')).toBeNull();
    expect(params.get('foo')).toBe('bar');
  });
  // 着地補正: 暫定の先頭（2）を URL へ書く navigate が遅れて着く間に GOTO(3) が走ると、
  // 3 の時点の effect は古い params（page=3）と比べて何もせず、その後 URL だけ 2 になっていた
  it('currentPage が変わらないまま URL が古い値へ変わっても、現在ページで書き直す', () => {
    const { result } = renderHook(() => useHelperWithSetter(3), {
      wrapper: wrapper(['/contents/1/view?page=3'])
    });
    expect(result.current.params).toBe('page=3');
    act(() => {
      result.current.setSearchParams(new URLSearchParams('page=2'), { replace: true });
    });
    expect(result.current.params).toBe('page=3');
  });
});
