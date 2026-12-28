import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('./apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from './apiFetch';
import { getUploadSettings, putUploadSettings, type UploadsSettings } from './uploadSettingsApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown, status = 200): Response {
  return { ok: true, status, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}

const settings: UploadsSettings = {
  maxFileBytes: 50 * 1024 * 1024 * 1024,
  diskReserveBytes: 1024 * 1024 * 1024,
  inboxFilesTotalBytes: 64 * 1024 * 1024 * 1024,
  inboxMainKindOrder: ['images', 'video', 'audio', 'text', 'other'],
  inboxVariantContentTypes: { images: 'cg', audio: 'voice' },
  taskHistoryRetentionDays: 365
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getUploadSettings', () => {
  it('GET /api/settings/uploads を叩き値を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson(settings));
    const result = await getUploadSettings();
    expect(result).toEqual(settings);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/settings/uploads');
  });

  it('失敗したらサーバーのエラー文言を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, { error: 'boom' }));
    await expect(getUploadSettings()).rejects.toThrow('boom');
  });

  it('サーバーがエラー文言を返さなければ既定の文言を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(getUploadSettings()).rejects.toThrow('アップロード設定の取得に失敗しました');
  });
});

describe('putUploadSettings', () => {
  it('丸ごと PUT する', async () => {
    mockApiFetch.mockResolvedValue(okJson(settings));
    const result = await putUploadSettings(settings);
    expect(result).toEqual(settings);
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/settings/uploads');
    expect(init).toMatchObject({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
  });

  it('403 はサーバーのメッセージを投げる（admin 限定）', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: 'この操作には管理者権限が必要です' }));
    await expect(putUploadSettings(settings)).rejects.toThrow('この操作には管理者権限が必要です');
  });
});
