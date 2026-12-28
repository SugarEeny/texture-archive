import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: { createPublisher: vi.fn() }
}));

import { api } from '../../../services/api';
import { ApiError } from '../../../services/apiFetch';
import { createMockPublisherInboxItem as mk } from '../../../test-utils/mockPublisherInboxItem';
import { usePublisherChoices } from './usePublisherChoices';

const mockCreate = vi.mocked(api.createPublisher);
const created = { id: 77, name: '新しい' } as never;

function setup() {
  const add = vi.fn();
  const reload = vi.fn();
  const hook = renderHook(() => usePublisherChoices({ add, reload }));
  return { ...hook, add, reload };
}

beforeEach(() => vi.clearAllMocks());

describe('usePublisherChoices', () => {
  it('既定は覚えた対応 → 候補 → 無し', () => {
    const { result } = setup();
    const r = mk({
      profileId: 1,
      remembered: { id: 5, name: 'R' },
      candidate: { id: 6, name: 'C', via: 'name' }
    });
    const c = mk({ profileId: 2, candidate: { id: 6, name: 'C', via: 'alias' } });
    const n = mk({ profileId: 3 });
    expect(result.current.selectionOf(r)).toEqual({ id: 5, name: 'R', created: false });
    expect(result.current.selectionOf(c)).toEqual({ id: 6, name: 'C', created: false });
    expect(result.current.selectionOf(n)).toBeNull();
  });

  it('既定の選択は同じ item なら同じ参照（行の React.memo を効かせる）', () => {
    const { result, rerender } = setup();
    const c = mk({ profileId: 2, candidate: { id: 6, name: 'C', via: 'name' } });
    const first = result.current.selectionOf(c);
    expect(result.current.selectionOf(c)).toBe(first);
    // 他の行を選んで state が変わっても、触っていない行の参照は変わらない
    act(() => result.current.choose(mk({ profileId: 9 }), { id: 1, name: 'a' }));
    rerender();
    expect(result.current.selectionOf(c)).toBe(first);
  });

  it('人が選ぶと行ごとに上書きされ、null で外せる', () => {
    const { result } = setup();
    const c = mk({ profileId: 2, candidate: { id: 6, name: 'C', via: 'name' } });
    const other = mk({ profileId: 3 });
    act(() => result.current.choose(c, { id: 9, name: 'Z' }));
    expect(result.current.selectionOf(c)).toEqual({ id: 9, name: 'Z', created: false });
    expect(result.current.selectionOf(other)).toBeNull();
    act(() => result.current.choose(c, null));
    expect(result.current.selectionOf(c)).toBeNull();
  });

  it('名前で作ると created:true で選んだ状態になり、選択肢へ足す', async () => {
    mockCreate.mockResolvedValue(created);
    const { result, add } = setup();
    const n = mk({ profileId: 3, name: ' 新しい ' });
    await act(() => result.current.createByName(n));
    expect(mockCreate).toHaveBeenCalledWith({ name: '新しい' });
    expect(add).toHaveBeenCalledWith(created);
    expect(result.current.selectionOf(n)).toEqual({ id: 77, name: '新しい', created: true });
  });

  it('409 は行にエラーを出し、一覧を取り直す', async () => {
    mockCreate.mockRejectedValue(new ApiError(409, '同じ名前があります'));
    const { result, reload } = setup();
    const n = mk({ profileId: 3 });
    await act(() => result.current.createByName(n));
    expect(result.current.errorOf(n)).toBe('同じ名前があります');
    expect(result.current.selectionOf(n)).toBeNull();
    expect(reload).toHaveBeenCalled();
  });

  it('409 以外の失敗は行のエラーだけ（取り直さない）', async () => {
    mockCreate.mockRejectedValue(new Error('落ちた'));
    const { result, reload } = setup();
    const n = mk({ profileId: 3 });
    await act(() => result.current.createByName(n));
    expect(result.current.errorOf(n)).toBe('落ちた');
    expect(reload).not.toHaveBeenCalled();
  });

  it('選び直すとエラーは消える', async () => {
    mockCreate.mockRejectedValue(new ApiError(409, 'x'));
    const { result } = setup();
    const n = mk({ profileId: 3 });
    await act(() => result.current.createByName(n));
    act(() => result.current.choose(n, { id: 1, name: 'a' }));
    expect(result.current.errorOf(n)).toBeNull();
  });
});
