import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StrictMode, useState } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useBrowserBackDismiss } from './useBrowserBackDismiss';
import { resetModalHistoryStackForTest } from '@/utils/modalHistoryStack';

const depth = () => (history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;

/** 保留中の microtask（巻き戻しの予約）と、jsdom の非同期な履歴移動を流し切る */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

/** 「閉じて同じ操作で別のモーダルを開く」（マスタの 統合…）を 1 画面で再現する */
function SwapHarness() {
  const [which, setWhich] = useState<'edit' | 'merge' | null>('edit');
  const close = () => setWhich(null);
  useBrowserBackDismiss(which === 'edit', close);
  useBrowserBackDismiss(which === 'merge', close);
  return (
    <div>
      <span>{which ?? 'none'}</span>
      <button onClick={() => setWhich('merge')}>swap</button>
    </div>
  );
}

describe('useBrowserBackDismiss', () => {
  beforeEach(() => {
    resetModalHistoryStackForTest();
    // 前のテストが残した印付きエントリの上で始めない
    history.pushState({}, '');
  });

  it('open の間は 1 段積み、戻るで close を呼ぶ', async () => {
    const close = vi.fn();
    renderHook(() => useBrowserBackDismiss(true, close));
    expect(depth()).toBe(1);

    act(() => history.back());

    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  it('open=false では積まない', () => {
    const lengthBefore = history.length;
    renderHook(() => useBrowserBackDismiss(false, vi.fn()));
    expect(history.length).toBe(lengthBefore);
  });

  it('外部で open=false になると積んだ段を巻き戻す', async () => {
    const close = vi.fn();
    const { rerender } = renderHook(({ open }) => useBrowserBackDismiss(open, close), {
      initialProps: { open: true }
    });

    rerender({ open: false });

    await waitFor(() => expect(depth()).toBe(0));
    expect(close).not.toHaveBeenCalled();
  });

  it('StrictMode の二重マウントでも開いたままで、戻る 1 回で閉じる', async () => {
    // open=true でマウントされるダイアログ（{mergeFrom && <EntityMergeDialog open />} 等）は
    // mount → cleanup → mount を受ける。cleanup の巻き戻しが自分を閉じてはいけない
    const close = vi.fn();
    const lengthBefore = history.length;
    renderHook(() => useBrowserBackDismiss(true, close), { wrapper: StrictMode });
    await settle();

    expect(close).not.toHaveBeenCalled();
    expect(depth()).toBe(1);
    expect(history.length).toBe(lengthBefore + 1);

    act(() => history.back());
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  it('閉じて同じ操作で別のモーダルを開くと、後のモーダルは開いたまま', async () => {
    render(<SwapHarness />);

    act(() => screen.getByRole('button', { name: 'swap' }).click());
    await settle();

    expect(screen.getByText('merge')).toBeInTheDocument();
    expect(depth()).toBe(1);
  });

  it('アンマウントで巻き戻す', async () => {
    const { unmount } = renderHook(() => useBrowserBackDismiss(true, vi.fn()));

    unmount();

    await waitFor(() => expect(depth()).toBe(0));
  });

  it('close の参照が変わっても積み直さず、最新の close を呼ぶ', async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = renderHook(({ close }) => useBrowserBackDismiss(true, close), {
      initialProps: { close: first }
    });
    const lengthAfterOpen = history.length;

    rerender({ close: latest });
    expect(history.length).toBe(lengthAfterOpen);

    act(() => history.back());
    await waitFor(() => expect(latest).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
  });

  it('2 本重ねて戻ると上だけ閉じる', async () => {
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    renderHook(() => useBrowserBackDismiss(true, closeLower));
    renderHook(() => useBrowserBackDismiss(true, closeUpper));
    expect(depth()).toBe(2);

    act(() => history.back());

    await waitFor(() => expect(closeUpper).toHaveBeenCalledTimes(1));
    await settle();
    expect(closeLower).not.toHaveBeenCalled();
    expect(depth()).toBe(1);
  });
});
