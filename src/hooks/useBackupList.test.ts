import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { api } from '../services/api';
import { useBackupList } from './useBackupList';

const rows = [
  { name: 'ta-backup-20260906-120000.db', bytes: 10, createdAt: '2026-09-06T03:00:00.000Z' }
];

describe('useBackupList', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('マウント時に取得し、届くまで isLoading', async () => {
    vi.spyOn(api, 'listBackups').mockResolvedValue(rows);
    const { result } = renderHook(() => useBackupList());

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.backups).toEqual(rows);
    expect(result.current.error).toBeNull();
  });

  it('失敗したらメッセージを持ち、isLoading は下りる', async () => {
    vi.spyOn(api, 'listBackups').mockRejectedValue(new Error('この操作には管理者権限が必要です'));
    const { result } = renderHook(() => useBackupList());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('この操作には管理者権限が必要です');
    expect(result.current.backups).toEqual([]);
  });

  it('refresh で取り直す', async () => {
    const list = vi.spyOn(api, 'listBackups').mockResolvedValueOnce([]).mockResolvedValueOnce(rows);
    const { result } = renderHook(() => useBackupList());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.refresh());

    expect(list).toHaveBeenCalledTimes(2);
    expect(result.current.backups).toEqual(rows);
  });
});
