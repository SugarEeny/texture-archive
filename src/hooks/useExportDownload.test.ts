import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useExportDownload } from './useExportDownload';
import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';

vi.mock('../utils/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

describe('useExportDownload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(triggerBlobDownload).mockClear();
  });

  it('取得した blob とサーバー由来のファイル名でダウンロードを起こす', async () => {
    const blob = new Blob(['db']);
    vi.spyOn(api, 'downloadExport').mockResolvedValue({ blob, filename: 'ta-backup-1.db' });

    const { result } = renderHook(() => useExportDownload());
    await act(async () => {
      await result.current.download('db');
    });

    expect(api.downloadExport).toHaveBeenCalledWith('db');
    expect(triggerBlobDownload).toHaveBeenCalledWith(blob, 'ta-backup-1.db');
    expect(result.current.error).toBeNull();
    expect(result.current.downloadingId).toBeNull();
  });

  it('実行中は downloadingId にその種別が入る', async () => {
    let resolveDownload: (v: { blob: Blob; filename: string }) => void = () => {};
    vi.spyOn(api, 'downloadExport').mockReturnValue(
      new Promise((resolve) => {
        resolveDownload = resolve;
      })
    );

    const { result } = renderHook(() => useExportDownload());
    act(() => {
      result.current.download('db');
    });

    await waitFor(() => expect(result.current.downloadingId).toBe('db'));

    await act(async () => {
      resolveDownload({ blob: new Blob(['x']), filename: 'a.db' });
    });
    expect(result.current.downloadingId).toBeNull();
  });

  it('失敗時はサーバーのメッセージを error に載せ、ダウンロードを起こさない', async () => {
    vi.spyOn(api, 'downloadExport').mockRejectedValue(
      new Error('この操作には管理者権限が必要です')
    );

    const { result } = renderHook(() => useExportDownload());
    await act(async () => {
      await result.current.download('db');
    });

    expect(result.current.error).toBe('この操作には管理者権限が必要です');
    expect(triggerBlobDownload).not.toHaveBeenCalled();
    // 失敗しても実行中のままにならない（ボタンが永久に disabled にならないこと）
    expect(result.current.downloadingId).toBeNull();
  });

  it('再実行すると前回のエラーを消す', async () => {
    vi.spyOn(api, 'downloadExport').mockRejectedValueOnce(new Error('失敗'));
    const { result } = renderHook(() => useExportDownload());
    await act(async () => {
      await result.current.download('db');
    });
    expect(result.current.error).toBe('失敗');

    vi.spyOn(api, 'downloadExport').mockResolvedValue({
      blob: new Blob(['x']),
      filename: 'a.db'
    });
    await act(async () => {
      await result.current.download('db');
    });

    expect(result.current.error).toBeNull();
  });
});
