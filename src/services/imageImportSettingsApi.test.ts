import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('./apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from './apiFetch';
import {
  getImageImportSettings,
  putImageImportSettings,
  type ImageImportSettings
} from './imageImportSettingsApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown, status = 200): Response {
  return { ok: true, status, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}

const settings: ImageImportSettings = {
  icon: { resize: { enabled: true, maxSize: 512 }, webp: { enabled: false, quality: 80 } },
  banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: true, quality: 70 } }
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getImageImportSettings', () => {
  it('GET /api/settings/image-import を叩き値を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson(settings));
    expect(await getImageImportSettings()).toEqual(settings);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/settings/image-import');
  });

  it('失敗したらサーバーのエラー文言を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, { error: 'boom' }));
    await expect(getImageImportSettings()).rejects.toThrow('boom');
  });

  it('サーバーがエラー文言を返さなければ既定の文言を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(getImageImportSettings()).rejects.toThrow(
      '取り込む画像の設定の取得に失敗しました'
    );
  });
});

describe('putImageImportSettings', () => {
  it('丸ごと PUT する', async () => {
    mockApiFetch.mockResolvedValue(okJson(settings));
    expect(await putImageImportSettings(settings)).toEqual(settings);
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/settings/image-import');
    expect(init).toMatchObject({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
  });

  it('403 はサーバーのメッセージを投げる（admin 限定）', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: 'この操作には管理者権限が必要です' }));
    await expect(putImageImportSettings(settings)).rejects.toThrow(
      'この操作には管理者権限が必要です'
    );
  });
});
