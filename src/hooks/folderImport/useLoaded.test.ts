import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useLoaded } from './useLoaded';

describe('useLoaded', () => {
  it('key が null の間は取得しない。key が付いたら取得する', async () => {
    const load = vi.fn().mockResolvedValue('値');
    const { result, rerender } = renderHook(({ key }) => useLoaded(key, load), {
      initialProps: { key: null as string | null }
    });
    expect(result.current).toMatchObject({ data: null, isLoading: false });
    expect(load).not.toHaveBeenCalled();
    rerender({ key: 'a' });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe('値'));
  });

  it('取り直しの間は前の値を保つ。失敗しても値は消さない', async () => {
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const { result } = renderHook(() => useLoaded('a', load));
    await waitFor(() => expect(result.current.data).toBe(1));
    act(() => result.current.reload());
    expect(result.current).toMatchObject({ data: 1, isLoading: false });
    await waitFor(() => expect(result.current.data).toBe(2));
    load.mockRejectedValueOnce(new Error('つながりません'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.error).toBe('つながりません'));
    expect(result.current.data).toBe(2);
  });

  it('key を変えた後に届いた、前の key の応答は捨てる', async () => {
    const resolvers: Record<string, (value: string) => void> = {};
    const { result, rerender } = renderHook(
      ({ key }) => useLoaded(key, () => new Promise<string>((r) => (resolvers[key] = r))),
      { initialProps: { key: 'a' } }
    );
    rerender({ key: 'b' });
    await act(async () => resolvers.b('B'));
    await act(async () => resolvers.a('A'));
    expect(result.current.data).toBe('B');
  });
});
