import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: { getStorageOverview: vi.fn() }
}));

import { api } from '../services/api';
import { useStorageOverview } from './useStorageOverview';

const mockGet = vi.mocked(api.getStorageOverview);

beforeEach(() => {
  mockGet.mockReset();
});

function overviewFixture(scannedAt: string) {
  return {
    disk: null,
    data: { total: 0, buckets: [] },
    contentTypes: [],
    contents: { items: [], restCount: 0, restBytes: 0 },
    trash: { bytes: 0, count: 0 },
    orphans: { items: [], bytes: 0, truncated: false },
    scannedAt,
    durationMs: 1
  };
}

describe('useStorageOverview', () => {
  it('マウント時に概要を取得する', async () => {
    mockGet.mockResolvedValue(overviewFixture('2026-08-14T00:00:00Z'));

    const { result } = renderHook(() => useStorageOverview());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.overview?.scannedAt).toBe('2026-08-14T00:00:00Z');
    expect(mockGet).toHaveBeenCalledWith(undefined);
  });

  it('rescan は force 付きで再取得する', async () => {
    mockGet.mockResolvedValue(overviewFixture('2026-08-14T00:00:00Z'));
    const { result } = renderHook(() => useStorageOverview());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    mockGet.mockResolvedValue(overviewFixture('2026-08-14T01:00:00Z'));
    await act(async () => {
      await result.current.rescan();
    });

    expect(mockGet).toHaveBeenLastCalledWith({ force: true });
    expect(result.current.overview?.scannedAt).toBe('2026-08-14T01:00:00Z');
  });

  it('失敗時はエラーメッセージを保持する', async () => {
    mockGet.mockRejectedValue(new Error('取得できません'));

    const { result } = renderHook(() => useStorageOverview());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('取得できません');
    expect(result.current.overview).toBeNull();
  });

  it('再試行が成功したらエラーを消す', async () => {
    mockGet.mockRejectedValue(new Error('取得できません'));
    const { result } = renderHook(() => useStorageOverview());
    await waitFor(() => expect(result.current.error).toBe('取得できません'));

    mockGet.mockResolvedValue(overviewFixture('2026-08-14T02:00:00Z'));
    await act(async () => {
      await result.current.reload();
    });

    expect(result.current.error).toBeNull();
  });
});
