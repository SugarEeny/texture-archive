import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';
import { useBackupDownload } from './useBackupDownload';

// ネットワークとブラウザのダウンロード API という2つの境界だけモックする
vi.mock('../utils/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

const NAME = 'ta-backup-20260906-120000.db';

describe('useBackupDownload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(triggerBlobDownload).mockClear();
  });

  it('取得してダウンロードを起こし、終わったら取得中を解く', async () => {
    const blob = new Blob(['db']);
    vi.spyOn(api, 'downloadBackup').mockResolvedValue({ blob, filename: NAME });
    const { result } = renderHook(() => useBackupDownload());

    await act(() => result.current.download(NAME));

    expect(api.downloadBackup).toHaveBeenCalledWith(NAME);
    expect(triggerBlobDownload).toHaveBeenCalledWith(blob, NAME);
    expect(result.current.downloadingName).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('失敗したらメッセージを持ち、取得中は解く', async () => {
    vi.spyOn(api, 'downloadBackup').mockRejectedValue(new Error('その控えはありません'));
    const { result } = renderHook(() => useBackupDownload());

    await act(() => result.current.download(NAME));

    expect(result.current.error).toBe('その控えはありません');
    expect(result.current.downloadingName).toBeNull();
    expect(triggerBlobDownload).not.toHaveBeenCalled();
  });
});
