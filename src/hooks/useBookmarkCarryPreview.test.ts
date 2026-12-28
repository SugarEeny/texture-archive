import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({ api: { getBookmarkCarryPreview: vi.fn() } }));

import { api } from '../services/api';
import { useBookmarkCarryPreview } from './useBookmarkCarryPreview';

const getPreview = vi.mocked(api.getBookmarkCarryPreview);
const BODY = { slots: [{ contentId: 5, keep: [], newFiles: [] }] };
const zero = { keep: 0, match: 0, delete: 0 };
const RESPONSE = { items: [], counts: { keep: 1, match: 0, delete: 1 }, others: zero };

// 波括弧が要る: mock を返すと vitest が後始末の関数として呼んでしまう
beforeEach(() => {
  getPreview.mockReset();
});

const render = (enabled: boolean) =>
  renderHook(
    ({ on }) => useBookmarkCarryPreview({ contentId: 5, enabled: on, getBody: () => BODY }),
    { initialProps: { on: enabled } }
  );

describe('useBookmarkCarryPreview', () => {
  it('再構築があれば 1 回だけ取り、取得中は loading・取れたら data を返す', async () => {
    getPreview.mockResolvedValue(RESPONSE);
    const { result, rerender } = render(true);
    expect(result.current).toEqual({ state: 'loading', show: true });
    await waitFor(() => expect(result.current.state).toEqual({ data: RESPONSE }));
    expect(result.current.show).toBe(true);
    rerender({ on: true });
    expect(getPreview).toHaveBeenCalledTimes(1);
    expect(getPreview).toHaveBeenCalledWith(5, BODY);
  });

  it('再構築が無ければ取りに行かず、何も出さない', () => {
    const { result } = render(false);
    expect(getPreview).not.toHaveBeenCalled();
    expect(result.current).toEqual({ state: null, show: false });
  });

  it('失敗は error（出す）。確定は止めないので例外にしない', async () => {
    getPreview.mockRejectedValue(new Error('boom'));
    const { result } = render(true);
    await waitFor(() => expect(result.current.state).toBe('error'));
    expect(result.current.show).toBe(true);
  });

  it('ブックマークが 0 件なら部品を出さない', async () => {
    getPreview.mockResolvedValue({ items: [], counts: zero, others: zero });
    const { result } = render(true);
    await waitFor(() => expect(typeof result.current.state).toBe('object'));
    expect(result.current.show).toBe(false);
  });

  it('他のユーザーのブックマークだけでも出す', async () => {
    getPreview.mockResolvedValue({ items: [], counts: zero, others: { ...zero, delete: 2 } });
    const { result } = render(true);
    await waitFor(() => expect(typeof result.current.state).toBe('object'));
    expect(result.current.show).toBe(true);
  });

  it('閉じる（アンマウント）前に返った結果は捨てる', async () => {
    let resolve: (v: typeof RESPONSE) => void = () => {};
    getPreview.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result, unmount } = render(true);
    unmount();
    resolve(RESPONSE);
    await Promise.resolve();
    expect(result.current.state).toBe('loading');
  });

  it('開き直す（マウントし直す）と取り直す', async () => {
    getPreview.mockResolvedValue(RESPONSE);
    const first = render(true);
    await waitFor(() => expect(typeof first.result.current.state).toBe('object'));
    first.unmount();
    render(true);
    expect(getPreview).toHaveBeenCalledTimes(2);
  });
});
