import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import { storageApi } from './storageApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, json: async () => body } as Response;
}

function errJson(body: unknown): Response {
  return { ok: false, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getStorageOverview', () => {
  it('概要を取得する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ scannedAt: '2026-08-14T00:00:00Z' }));

    const result = await storageApi.getStorageOverview();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/overview');
    expect(result.scannedAt).toBe('2026-08-14T00:00:00Z');
  });

  it('force 指定で再スキャンを要求する', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));

    await storageApi.getStorageOverview({ force: true });

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/overview?force=1');
  });

  it('失敗したら日本語メッセージで throw する', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));

    await expect(storageApi.getStorageOverview()).rejects.toThrow(
      'ストレージ情報の取得に失敗しました'
    );
  });
});

describe('deleteStagingLeftovers', () => {
  it('contentIds を body に載せて DELETE する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deleted: [1], skipped: [], deletedBytes: 10 }));

    const result = await storageApi.deleteStagingLeftovers([1, 2]);

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/staging', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentIds: [1, 2] })
    });
    expect(result.deleted).toEqual([1]);
  });

  it('サーバーの拒否理由をそのまま伝える', async () => {
    mockApiFetch.mockResolvedValue(errJson({ error: 'この操作には管理者権限が必要です' }));

    await expect(storageApi.deleteStagingLeftovers([1])).rejects.toThrow(
      'この操作には管理者権限が必要です'
    );
  });
});

describe('deletePageCache / deleteTranscodeLeftovers', () => {
  it('ページキャッシュを全削除する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deletedBytes: 100 }));

    const result = await storageApi.deletePageCache();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/page-cache', { method: 'DELETE' });
    expect(result.deletedBytes).toBe(100);
  });

  it('採録サムネイルの孤児を削除する（body は送らない）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deletedCount: 2, deletedBytes: 3000 }));

    const result = await storageApi.deleteInboxThumbnailOrphans();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/inbox-thumbnails', {
      method: 'DELETE'
    });
    expect(result).toEqual({ deletedCount: 2, deletedBytes: 3000 });
  });

  it('プロフィール・プラン画像の孤児を削除する（body は送らない）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deletedCount: 3, deletedBytes: 900 }));

    const result = await storageApi.deleteInboxProfileImageOrphans();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/inbox-profile-images', {
      method: 'DELETE'
    });
    expect(result).toEqual({ deletedCount: 3, deletedBytes: 900 });
  });

  it('採録の作品ファイル残骸を削除する（body は送らない）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deletedCount: 1, deletedBytes: 500 }));

    const result = await storageApi.deleteInboxFileLeftovers();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/inbox-files', {
      method: 'DELETE'
    });
    expect(result).toEqual({ deletedCount: 1, deletedBytes: 500 });
  });

  it('transcode 孤立を削除する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deleted: ['a'], deletedBytes: 70 }));

    const result = await storageApi.deleteTranscodeLeftovers();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/transcode', { method: 'DELETE' });
    expect(result.deleted).toEqual(['a']);
  });
});

describe('getStorageCleanupTargets', () => {
  it('削除候補を取得する', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({
        staging: { items: [], activeCount: 0 },
        transcode: { items: [] },
        pageCache: { bytes: 0 },
        inboxThumbnails: { count: 2, bytes: 3000 },
        inboxFiles: { count: 1, bytes: 500 },
        inboxProfileImages: { count: 3, bytes: 900 }
      })
    );

    const result = await storageApi.getStorageCleanupTargets();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/storage/cleanup-targets');
    expect(result.pageCache.bytes).toBe(0);
    expect(result.inboxFiles).toEqual({ count: 1, bytes: 500 });
    expect(result.inboxProfileImages).toEqual({ count: 3, bytes: 900 });
  });
});
