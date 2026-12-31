import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: {
    registerInboxTags: vi.fn(),
    aliasInboxTags: vi.fn(),
    splitInboxTags: vi.fn(),
    hideInboxTags: vi.fn()
  }
}));

import { api } from '../../../services/api';
import { useTagDecision } from './useTagDecision';

const SPLIT = {
  splits: [{ name: '猫(メイド)', tagIds: [1, 2], newNames: [] }],
  newTags: []
};

const setup = (
  similar: { id: number; name: string; exact: boolean }[] = [],
  split: { splitRequest: typeof SPLIT | null; startWithSplit: boolean } = {
    splitRequest: null,
    startWithSplit: false
  }
) => {
  const onDecided = vi.fn();
  const onFailed = vi.fn();
  const names = ['ねこみみ', 'ネコミミ'];
  const { result } = renderHook(() =>
    useTagDecision({ names, similar, ...split, onDecided, onFailed })
  );
  return { result, onDecided, onFailed, names };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.registerInboxTags).mockResolvedValue({ tagCount: 2, workCount: 3 });
  vi.mocked(api.aliasInboxTags).mockResolvedValue({ tagCount: 2, workCount: 3 });
  vi.mocked(api.hideInboxTags).mockResolvedValue(undefined);
});

describe('useTagDecision', () => {
  it('表記の違いだけのタグがあれば「別名にする」、無ければ「新しく登録」から始まる', () => {
    expect(setup([{ id: 1, name: '猫耳', exact: true }]).result.current).toMatchObject({
      action: 'alias',
      target: { id: 1, name: '猫耳' }
    });
    expect(setup([{ id: 1, name: '猫', exact: false }]).result.current).toMatchObject({
      action: 'register',
      target: null
    });
  });

  it('新しく登録は、選んだ分類と成人向けを送る', async () => {
    const { result, onDecided, names } = setup();
    act(() => {
      result.current.setCategoryId(4);
      result.current.setAdult(true);
    });
    await act(() => result.current.submit());
    expect(api.registerInboxTags).toHaveBeenCalledWith({
      names,
      categoryId: 4,
      adult: true,
      parentIds: [],
      primaryParentId: null
    });
    expect(onDecided).toHaveBeenCalledWith(names);
  });

  it('別名は、まとめ先を選ぶまで決められない', async () => {
    const { result, names } = setup();
    act(() => result.current.setAction('alias'));
    expect(result.current.canSubmit).toBe(false);
    act(() => result.current.setTarget({ id: 7, name: '猫耳' }));
    expect(result.current.canSubmit).toBe(true);
    await act(() => result.current.submit());
    expect(api.aliasInboxTags).toHaveBeenCalledWith({ names, tagId: 7 });
  });

  it('分けられて、確かめるだけなら「分ける」から始まる。表記の違いだけのタグがあれば別名が先', () => {
    const split = { splitRequest: SPLIT, startWithSplit: true };
    expect(setup([], split).result.current.action).toBe('split');
    expect(setup([{ id: 1, name: '猫耳', exact: true }], split).result.current.action).toBe(
      'alias'
    );
  });

  it('分けられないものは送れない', async () => {
    const { result } = setup();
    act(() => result.current.setAction('split'));
    expect(result.current.canSubmit).toBe(false);
    const ready = setup([], { splitRequest: SPLIT, startWithSplit: true });
    await act(() => ready.result.current.submit());
    expect(api.splitInboxTags).toHaveBeenCalledWith(SPLIT);
    expect(ready.onDecided).toHaveBeenCalled();
  });

  it('失敗したら理由を渡し、決めたことにはしない', async () => {
    vi.mocked(api.hideInboxTags).mockRejectedValue(new Error('失敗の理由'));
    const { result, onDecided, onFailed } = setup();
    act(() => result.current.setAction('hide'));
    await act(() => result.current.submit());
    expect(onFailed).toHaveBeenCalledWith('失敗の理由');
    expect(onDecided).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });
});
