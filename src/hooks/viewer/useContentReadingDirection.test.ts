import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContentReadingDirection } from './useContentReadingDirection';

vi.mock('../../services/api', () => ({
  api: { updateContent: vi.fn() }
}));

import { api } from '../../services/api';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useContentReadingDirection', () => {
  it('初期値は content.readingDirection', () => {
    const { result } = renderHook(() =>
      useContentReadingDirection({ id: 1, readingDirection: 'rtl' })
    );
    expect(result.current.value).toBe('rtl');
  });

  it('readingDirection が undefined/null なら null になる', () => {
    const { result } = renderHook(() =>
      useContentReadingDirection({ id: 1, readingDirection: undefined })
    );
    expect(result.current.value).toBeNull();
  });

  it('作品 id が変わるとその作品の値へ切り替わる', () => {
    type Content = { id: number; readingDirection: 'rtl' | 'ltr' | null | undefined };
    const { result, rerender } = renderHook(
      (content: Content) => useContentReadingDirection(content),
      { initialProps: { id: 1, readingDirection: 'rtl' } as Content }
    );
    expect(result.current.value).toBe('rtl');
    rerender({ id: 2, readingDirection: 'ltr' } as Content);
    expect(result.current.value).toBe('ltr');
  });

  it('save は楽観的に値を更新し、api.updateContent を呼ぶ', async () => {
    vi.mocked(api.updateContent).mockResolvedValue({ success: true });
    const { result } = renderHook(() =>
      useContentReadingDirection({ id: 1, readingDirection: null })
    );

    let savePromise!: Promise<void>;
    act(() => {
      savePromise = result.current.save('rtl');
    });
    // await の前でも楽観的に反映されている
    expect(result.current.value).toBe('rtl');

    await act(async () => {
      await savePromise;
    });
    expect(api.updateContent).toHaveBeenCalledWith(1, { readingDirection: 'rtl' });
    expect(result.current.value).toBe('rtl');
  });

  it('save が失敗したら元の値に戻る', async () => {
    vi.mocked(api.updateContent).mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() =>
      useContentReadingDirection({ id: 1, readingDirection: 'ltr' })
    );

    await act(async () => {
      await result.current.save('rtl');
    });
    expect(result.current.value).toBe('ltr');
  });

  it('null（未設定へ戻す）も保存できる', async () => {
    vi.mocked(api.updateContent).mockResolvedValue({ success: true });
    const { result } = renderHook(() =>
      useContentReadingDirection({ id: 1, readingDirection: 'rtl' })
    );
    await act(async () => {
      await result.current.save(null);
    });
    expect(api.updateContent).toHaveBeenCalledWith(1, { readingDirection: null });
    expect(result.current.value).toBeNull();
  });
});
