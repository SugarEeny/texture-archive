import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';
import { useVideoFileSwitchNavigation } from './useVideoFileSwitchNavigation';

const navigateMock = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock
}));

describe('useVideoFileSwitchNavigation', () => {
  beforeEach(() => {
    navigateMock.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('popstate で navigate(/contents/:id/view?file=N&restart=1, replace) が 1 回呼ばれる', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVideoFileSwitchNavigation(10, closeModal));

    act(() => {
      result.current(2);
    });

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(navigateMock).toHaveBeenCalledTimes(1);
    expect(navigateMock).toHaveBeenCalledWith('/contents/10/view?file=2&restart=1', {
      replace: true
    });
  });

  it('popstate の前には navigate を呼ばない', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVideoFileSwitchNavigation(10, closeModal));

    act(() => {
      result.current(2);
    });

    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('2 回目の popstate では navigate を呼ばない（冪等）', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVideoFileSwitchNavigation(10, closeModal));

    act(() => {
      result.current(2);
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

  it('呼び出しで closeModal が 1 回呼ばれる', () => {
    const closeModal = vi.fn();
    const { result } = renderHook(() => useVideoFileSwitchNavigation(10, closeModal));

    act(() => {
      result.current(2);
    });

    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  it('実モーダルの登録 → 選択 → 巻き戻しの popstate で replace 遷移が 1 回だけ起きる', async () => {
    // 先行テストが解消しないまま残したリスナが他の URL で呼ばれるため、対象 URL だけ数える
    const callsTo = (url: string) => navigateMock.mock.calls.filter((c) => c[0] === url);
    history.pushState({}, '');
    const { result } = renderHook(() => {
      const [open, setOpen] = useState(true);
      useBrowserBackDismiss(open, () => setOpen(false));
      return useVideoFileSwitchNavigation(10, () => setOpen(false));
    });

    act(() => result.current(9));

    await waitFor(() => expect(callsTo('/contents/10/view?file=9&restart=1')).toHaveLength(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(callsTo('/contents/10/view?file=9&restart=1')).toHaveLength(1);
    expect(callsTo('/contents/10/view?file=9&restart=1')[0][1]).toEqual({ replace: true });
  });
});
