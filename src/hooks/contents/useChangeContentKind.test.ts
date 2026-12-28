import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({ api: { changeContentKind: vi.fn() } }));

import { api } from '../../services/api';
import { useChangeContentKind } from './useChangeContentKind';

const changeContentKind = vi.mocked(api.changeContentKind);
const BODY = { to: 'social_media', author: { id: 1, name: 'a' } } as const;
const RESULT = { id: 5, platformType: 'social_media' } as const;

// 波括弧が要る: mock を返すと vitest が後始末の関数として呼んでしまう
beforeEach(() => {
  changeContentKind.mockReset();
});

describe('useChangeContentKind', () => {
  it('成功すると対象の id とボディを送り、onChanged に結果を渡す', async () => {
    changeContentKind.mockResolvedValue(RESULT);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useChangeContentKind({ contentId: 5, onChanged }));
    act(() => result.current.submit(BODY));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(RESULT));
    expect(changeContentKind).toHaveBeenCalledWith(5, BODY);
    expect(result.current.submitting).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('失敗するとサーバーの文言を error に出し、onChanged は呼ばない', async () => {
    changeContentKind.mockRejectedValue(new Error('ゴミ箱にある作品は種類を変えられません'));
    const onChanged = vi.fn();
    const { result } = renderHook(() => useChangeContentKind({ contentId: 5, onChanged }));
    act(() => result.current.submit(BODY));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error).toBe('ゴミ箱にある作品は種類を変えられません');
    expect(result.current.submitting).toBe(false);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('Error 以外で失敗したときは既定の文言', async () => {
    changeContentKind.mockRejectedValue('boom');
    const { result } = renderHook(() => useChangeContentKind({ contentId: 5, onChanged: vi.fn() }));
    act(() => result.current.submit(BODY));
    await waitFor(() => expect(result.current.error).toBe('作品の種類を変えられませんでした'));
  });

  it('送信中は二重に送らず、閉じられない。終われば閉じられる', async () => {
    let resolve: (v: typeof RESULT) => void = () => {};
    changeContentKind.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useChangeContentKind({ contentId: 5, onChanged: vi.fn() }));
    act(() => result.current.submit(BODY));
    act(() => result.current.submit(BODY));
    expect(changeContentKind).toHaveBeenCalledTimes(1);
    expect(result.current.submitting).toBe(true);
    expect(result.current.canClose).toBe(false);
    await act(async () => resolve(RESULT));
    expect(result.current.canClose).toBe(true);
  });

  it('失敗のあと再送でき、再送のとき前のエラーは消える', async () => {
    changeContentKind.mockRejectedValueOnce(new Error('x'));
    changeContentKind.mockResolvedValueOnce(RESULT);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useChangeContentKind({ contentId: 5, onChanged }));
    act(() => result.current.submit(BODY));
    await waitFor(() => expect(result.current.error).toBe('x'));
    act(() => result.current.submit(BODY));
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });
});
