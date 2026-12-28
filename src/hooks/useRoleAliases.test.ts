import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRoleAliases } from './useRoleAliases';
import { api } from '../services/api';
import type { RoleAlias } from '../services/api';

vi.mock('../services/api');

const ROWS: RoleAlias[] = [
  {
    id: 1,
    platformId: 3,
    platform: 'サイトA',
    sourceRole: '作画',
    creatorTypeId: 'illust',
    creatorType: 'イラスト'
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getRoleAliases).mockResolvedValue(ROWS);
  vi.mocked(api.createRoleAlias).mockResolvedValue(ROWS[0]);
  vi.mocked(api.updateRoleAlias).mockResolvedValue(ROWS[0]);
  vi.mocked(api.deleteRoleAlias).mockResolvedValue(undefined);
});

describe('useRoleAliases', () => {
  it('マウント後に全件を取得する（絞り込み無しは引数無し）', async () => {
    const { result } = renderHook(() => useRoleAliases());
    await act(async () => {});
    expect(api.getRoleAliases).toHaveBeenCalledWith(undefined);
    expect(result.current.aliases).toEqual(ROWS);
    expect(result.current.isLoading).toBe(false);
  });

  it('platformId を変えると絞り込んで取り直す', async () => {
    const { result } = renderHook(() => useRoleAliases());
    await act(async () => {});
    act(() => result.current.setPlatformId(3));
    await act(async () => {});
    expect(api.getRoleAliases).toHaveBeenLastCalledWith(3);
    expect(result.current.platformId).toBe(3);
  });

  it('作成 / 更新 / 削除の後に同じ絞り込みで取り直す', async () => {
    const { result } = renderHook(() => useRoleAliases());
    await act(async () => {});
    await act(async () => {
      await result.current.createRoleAlias({
        platformId: 3,
        sourceRole: '原作',
        creatorTypeId: 'author'
      });
      await result.current.updateRoleAlias(1, { creatorTypeId: 'author' });
      await result.current.deleteRoleAlias(1);
    });
    expect(api.createRoleAlias).toHaveBeenCalledWith({
      platformId: 3,
      sourceRole: '原作',
      creatorTypeId: 'author'
    });
    expect(api.updateRoleAlias).toHaveBeenCalledWith(1, { creatorTypeId: 'author' });
    expect(api.deleteRoleAlias).toHaveBeenCalledWith(1);
    expect(api.getRoleAliases).toHaveBeenCalledTimes(4);
  });

  it('取得に失敗したら error を持つ', async () => {
    vi.mocked(api.getRoleAliases).mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => useRoleAliases());
    await act(async () => {});
    expect(result.current.error).toBe('403');
    expect(result.current.aliases).toEqual([]);
  });
});
