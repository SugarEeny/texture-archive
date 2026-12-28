import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';
import { useVariantSwitchNavigation } from './useVariantSwitchNavigation';

const navigateMock = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock
}));

describe('useVariantSwitchNavigation', () => {
  beforeEach(() => {
    navigateMock.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectVariant 後に popstate を dispatch すると navigate が1回呼ばれる', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVariantSwitchNavigation(closeModal));

    act(() => {
      result.current(42);
    });

    expect(closeModal).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(navigateMock).toHaveBeenCalledTimes(1);
    expect(navigateMock).toHaveBeenCalledWith('/contents/42/view', { replace: true });
  });

  // 差分タブから別バリアントの該当ページへ飛ぶ。省略時の URL は従来どおり
  it('opts を渡すと切替先の URL にクエリが付く', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVariantSwitchNavigation(closeModal));

    act(() => {
      result.current(42, { page: 7 });
    });
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(navigateMock).toHaveBeenCalledWith('/contents/42/view?page=7', { replace: true });
  });

  it('popstate の前には navigate を呼ばない', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVariantSwitchNavigation(closeModal));

    act(() => {
      result.current(42);
    });

    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('2回目の popstate では navigate を呼ばない（冪等）', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVariantSwitchNavigation(closeModal));

    act(() => {
      result.current(42);
    });
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    navigateMock.mockClear();

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('selectVariant を呼ぶと closeModal が呼ばれる', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVariantSwitchNavigation(closeModal));

    act(() => {
      result.current(42);
    });

    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  // 実フックの連携: 選択 → モーダルを閉じる → 巻き戻しの popstate を合図に replace 遷移が 1 回
  it('実モーダルの登録 → 選択 → 巻き戻しの popstate で replace 遷移が 1 回だけ起きる', async () => {
    // 先行テストが解消しないまま残したリスナが他の URL で呼ばれるため、対象 URL だけ数える
    const callsTo = (url: string) => navigateMock.mock.calls.filter((c) => c[0] === url);
    history.pushState({}, '');
    const { result } = renderHook(() => {
      const [open, setOpen] = useState(true);
      useBrowserBackDismiss(open, () => setOpen(false));
      return useVariantSwitchNavigation(() => setOpen(false));
    });
    expect(navigateMock).not.toHaveBeenCalled();

    act(() => result.current(4242));

    await waitFor(() => expect(callsTo('/contents/4242/view')).toHaveLength(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(callsTo('/contents/4242/view')).toHaveLength(1);
    expect(callsTo('/contents/4242/view')[0][1]).toEqual({ replace: true });
  });
});
