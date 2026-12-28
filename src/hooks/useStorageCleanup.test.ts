import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: {
    getStorageCleanupTargets: vi.fn(),
    deletePageCache: vi.fn(),
    deleteStagingLeftovers: vi.fn(),
    deleteTranscodeLeftovers: vi.fn(),
    deleteInboxThumbnailOrphans: vi.fn(),
    deleteInboxFileLeftovers: vi.fn(),
    deleteInboxProfileImageOrphans: vi.fn()
  }
}));

import { api } from '../services/api';
import { useStorageCleanup } from './useStorageCleanup';

const mockTargets = vi.mocked(api.getStorageCleanupTargets);
const mockPageCache = vi.mocked(api.deletePageCache);
const mockStaging = vi.mocked(api.deleteStagingLeftovers);
const mockTranscode = vi.mocked(api.deleteTranscodeLeftovers);
const mockInboxThumbnails = vi.mocked(api.deleteInboxThumbnailOrphans);
const mockInboxProfileImages = vi.mocked(api.deleteInboxProfileImageOrphans);
const mockInboxFiles = vi.mocked(api.deleteInboxFileLeftovers);

function targetsFixture(over: Partial<ReturnType<typeof baseTargets>> = {}) {
  return { ...baseTargets(), ...over };
}

function baseTargets() {
  return {
    staging: {
      items: [{ contentId: 7, bytes: 100, reason: 'no-content' as const }],
      activeCount: 0
    },
    transcode: { items: [{ name: 'stale_0_1', bytes: 70 }] },
    pageCache: { bytes: 40 },
    inboxThumbnails: { count: 2, bytes: 3000 },
    inboxFiles: { count: 1, bytes: 500 },
    inboxProfileImages: { count: 3, bytes: 900 }
  };
}

beforeEach(() => {
  mockTargets.mockReset().mockResolvedValue(targetsFixture());
  mockPageCache.mockReset().mockResolvedValue({ deletedBytes: 40 });
  mockStaging.mockReset().mockResolvedValue({ deleted: [7], skipped: [], deletedBytes: 100 });
  mockTranscode.mockReset().mockResolvedValue({ deleted: ['stale_0_1'], deletedBytes: 70 });
});

describe('useStorageCleanup', () => {
  it('マウント時に削除候補を取得する', async () => {
    const { result } = renderHook(() => useStorageCleanup(vi.fn()));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.targets?.pageCache.bytes).toBe(40);
  });

  it('staging の選択をトグルできる', async () => {
    const { result } = renderHook(() => useStorageCleanup(vi.fn()));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.toggleStaging(7));
    expect(result.current.selectedStagingIds).toEqual([7]);

    act(() => result.current.toggleStaging(7));
    expect(result.current.selectedStagingIds).toEqual([]);
  });

  it('ページキャッシュ削除の後に候補を取り直し、変更を通知する', async () => {
    const onChanged = vi.fn();
    const { result } = renderHook(() => useStorageCleanup(onChanged));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.deletePageCache();
    });

    expect(mockPageCache).toHaveBeenCalled();
    // 削除後は容量表示も古くなるため、概要側にも再取得を促す
    expect(onChanged).toHaveBeenCalled();
    expect(mockTargets).toHaveBeenCalledTimes(2);
  });

  it('選択した staging だけを削除し、選択を空に戻す', async () => {
    const { result } = renderHook(() => useStorageCleanup(vi.fn()));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.toggleStaging(7));

    await act(async () => {
      await result.current.deleteStaging();
    });

    expect(mockStaging).toHaveBeenCalledWith([7]);
    expect(result.current.selectedStagingIds).toEqual([]);
  });

  it('サーバーが受信中を理由にスキップした件数を伝える', async () => {
    mockStaging.mockResolvedValue({
      deleted: [],
      skipped: [{ contentId: 7, reason: 'not-leftover' }],
      deletedBytes: 0
    });
    const { result } = renderHook(() => useStorageCleanup(vi.fn()));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.toggleStaging(7));

    await act(async () => {
      await result.current.deleteStaging();
    });

    expect(result.current.skippedCount).toBe(1);
  });

  it('削除に失敗したらエラーを保持し、候補は取り直さない', async () => {
    mockTranscode.mockRejectedValue(new Error('この操作には管理者権限が必要です'));
    const onChanged = vi.fn();
    const { result } = renderHook(() => useStorageCleanup(onChanged));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.deleteTranscode();
    });

    expect(result.current.error).toBe('この操作には管理者権限が必要です');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('採録サムネイルの孤児を削除したら候補を取り直し、変更を通知する', async () => {
    const onChanged = vi.fn();
    mockInboxThumbnails.mockResolvedValue({ deletedCount: 2, deletedBytes: 3000 });
    const { result } = renderHook(() => useStorageCleanup(onChanged));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockTargets.mockClear();

    await act(async () => {
      await result.current.deleteInboxThumbnails();
    });

    expect(mockInboxThumbnails).toHaveBeenCalled();
    expect(mockTargets).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalled();
  });

  it('プロフィール・プラン画像の孤児を削除したら候補を取り直し、変更を通知する', async () => {
    const onChanged = vi.fn();
    mockInboxProfileImages.mockResolvedValue({ deletedCount: 3, deletedBytes: 900 });
    const { result } = renderHook(() => useStorageCleanup(onChanged));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockTargets.mockClear();

    await act(async () => {
      await result.current.deleteInboxProfileImages();
    });

    expect(mockInboxProfileImages).toHaveBeenCalled();
    expect(mockTargets).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalled();
  });

  it('採録の作品ファイルの残骸を削除したら候補を取り直し、変更を通知する', async () => {
    const onChanged = vi.fn();
    mockInboxFiles.mockResolvedValue({ deletedCount: 1, deletedBytes: 500 });
    const { result } = renderHook(() => useStorageCleanup(onChanged));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockTargets.mockClear();

    await act(async () => {
      await result.current.deleteInboxFiles();
    });

    expect(mockInboxFiles).toHaveBeenCalled();
    expect(mockTargets).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalled();
  });
});
