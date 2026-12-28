import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCreatorTypes } from './useCreatorTypes';
import { api } from '../services/api';
import type { CreatorTypeWithUsage } from '../services/api';

vi.mock('../services/api');

const mockRefresh = vi.fn(async () => {});
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: mockRefresh })
}));

const ROWS: CreatorTypeWithUsage[] = [
  { id: 'author', name: '作者', builtin: true, usageCount: 3, aliasCount: 0 },
  { id: 'colorist', name: '彩色', builtin: false, usageCount: 0, aliasCount: 1 }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCreatorTypes).mockResolvedValue(ROWS);
  vi.mocked(api.createCreatorType).mockResolvedValue({ ...ROWS[1], id: 'new' });
  vi.mocked(api.updateCreatorType).mockResolvedValue(ROWS[1]);
  vi.mocked(api.deleteCreatorType).mockResolvedValue(undefined);
});

describe('useCreatorTypes', () => {
  it('マウント後に一覧を取得する', async () => {
    const { result } = renderHook(() => useCreatorTypes());
    expect(result.current.isLoading).toBe(true);
    await act(async () => {});
    expect(result.current.creatorTypes).toEqual(ROWS);
    expect(result.current.isLoading).toBe(false);
  });

  // 取り込みダイアログの役割 Select は master-data から引く。ここを取り直さないと新しい役割が出ない
  it('作成後は一覧と master-data の両方を取り直す', async () => {
    const { result } = renderHook(() => useCreatorTypes());
    await act(async () => {
      await result.current.createCreatorType({ id: 'new', name: '新規' });
    });
    expect(api.createCreatorType).toHaveBeenCalledWith({ id: 'new', name: '新規' });
    expect(api.getCreatorTypes).toHaveBeenCalledTimes(2);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('改名後も取り直す', async () => {
    const { result } = renderHook(() => useCreatorTypes());
    await act(async () => {
      await result.current.updateCreatorType('colorist', { name: '色彩' });
    });
    expect(api.updateCreatorType).toHaveBeenCalledWith('colorist', { name: '色彩' });
    expect(api.getCreatorTypes).toHaveBeenCalledTimes(2);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('削除後も取り直す', async () => {
    const { result } = renderHook(() => useCreatorTypes());
    await act(async () => {
      await result.current.deleteCreatorType('colorist');
    });
    expect(api.deleteCreatorType).toHaveBeenCalledWith('colorist');
    expect(api.getCreatorTypes).toHaveBeenCalledTimes(2);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  // 409 等はダイアログ側が文言にする。ここで握り潰すと入力が消える
  it('更新系の失敗は投げ直し、一覧は取り直さない', async () => {
    vi.mocked(api.deleteCreatorType).mockRejectedValue(new Error('使用中'));
    const { result } = renderHook(() => useCreatorTypes());
    await act(async () => {});
    await expect(result.current.deleteCreatorType('author')).rejects.toThrow('使用中');
    expect(api.getCreatorTypes).toHaveBeenCalledTimes(1);
  });
});
