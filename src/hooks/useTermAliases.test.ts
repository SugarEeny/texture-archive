import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTermAliases } from './useTermAliases';
import { api } from '../services/api';
import type { TermAlias, SiteTermKind } from '../services/api';

vi.mock('../services/api');

const ROWS: TermAlias[] = [
  {
    id: 1,
    platformId: 3,
    platform: 'サイトA',
    kind: 'workFormat',
    sourceTerm: 'コミック',
    targetId: 'manga',
    target: '漫画'
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTermAliases).mockResolvedValue(ROWS);
  vi.mocked(api.createTermAlias).mockResolvedValue(ROWS[0]);
  vi.mocked(api.updateTermAlias).mockResolvedValue(ROWS[0]);
  vi.mocked(api.deleteTermAlias).mockResolvedValue(undefined);
});

describe('useTermAliases', () => {
  it('マウント後に kind で絞り込んで全件を取得する（プラットフォーム絞り込み無しは undefined）', async () => {
    const { result } = renderHook(() => useTermAliases('workFormat'));
    await act(async () => {});
    expect(api.getTermAliases).toHaveBeenCalledWith({ kind: 'workFormat', platformId: undefined });
    expect(result.current.aliases).toEqual(ROWS);
    expect(result.current.isLoading).toBe(false);
  });

  it('kind を変えて呼び直すと（タブ切り替え相当）新しい kind で取り直す', async () => {
    const { rerender } = renderHook(({ kind }) => useTermAliases(kind), {
      initialProps: { kind: 'workFormat' as SiteTermKind }
    });
    await act(async () => {});
    rerender({ kind: 'ageRating' });
    await act(async () => {});
    expect(api.getTermAliases).toHaveBeenLastCalledWith({
      kind: 'ageRating',
      platformId: undefined
    });
  });

  it('platformId を変えると絞り込んで取り直す', async () => {
    const { result } = renderHook(() => useTermAliases('workFormat'));
    await act(async () => {});
    act(() => result.current.setPlatformId(3));
    await act(async () => {});
    expect(api.getTermAliases).toHaveBeenLastCalledWith({ kind: 'workFormat', platformId: 3 });
    expect(result.current.platformId).toBe(3);
  });

  it('作成 / 更新 / 削除の後に同じ絞り込みで取り直す', async () => {
    const { result } = renderHook(() => useTermAliases('workFormat'));
    await act(async () => {});
    await act(async () => {
      await result.current.createTermAlias({
        platformId: 3,
        kind: 'workFormat',
        sourceTerm: 'ボイス・ASMR',
        targetId: 'voice'
      });
      await result.current.updateTermAlias(1, { targetId: 'manga' });
      await result.current.deleteTermAlias(1);
    });
    expect(api.createTermAlias).toHaveBeenCalledWith({
      platformId: 3,
      kind: 'workFormat',
      sourceTerm: 'ボイス・ASMR',
      targetId: 'voice'
    });
    expect(api.updateTermAlias).toHaveBeenCalledWith(1, { targetId: 'manga' });
    expect(api.deleteTermAlias).toHaveBeenCalledWith(1);
    expect(api.getTermAliases).toHaveBeenCalledTimes(4);
  });

  it('取得に失敗したら error を持つ', async () => {
    vi.mocked(api.getTermAliases).mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => useTermAliases('ageRating'));
    await act(async () => {});
    expect(result.current.error).toBe('403');
    expect(result.current.aliases).toEqual([]);
  });
});
