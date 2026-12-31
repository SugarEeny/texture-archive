import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../services/api', () => ({ api: { getInboxTagUsage: vi.fn() } }));

import { api } from '../../../services/api';
import { useTagUsage } from './useTagInbox';

const mockUsage = vi.mocked(api.getInboxTagUsage);

beforeEach(() => {
  vi.useFakeTimers();
  mockUsage.mockReset();
  mockUsage.mockImplementation(async (names) => ({ workCount: names.length, samples: [] }));
});
afterEach(() => vi.useRealTimers());

describe('useTagUsage', () => {
  it('続けて選び直している間は数えず、止まってから 1 回だけ数える', async () => {
    const { result, rerender } = renderHook(({ names }) => useTagUsage(names), {
      initialProps: { names: ['a'] }
    });
    await act(() => vi.advanceTimersByTimeAsync(100));
    rerender({ names: ['a', 'b'] });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(mockUsage).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(mockUsage).toHaveBeenCalledExactlyOnceWith(['a', 'b']);
    expect(result.current.data?.workCount).toBe(2);
  });

  it('選び直した直後は、前の数を見せない', async () => {
    const { result, rerender } = renderHook(({ names }) => useTagUsage(names), {
      initialProps: { names: ['a'] }
    });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(result.current.data?.workCount).toBe(1);
    rerender({ names: ['a', 'b'] });
    expect(result.current.data).toBeNull();
  });
});
