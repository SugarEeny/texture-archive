import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import { settingsApi } from './settingsApi';

const mockApiFetch = vi.mocked(apiFetch);

function res(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(
    res({ bookmarkLists: true, contentLists: true, playlists: true, dashboards: true })
  );
});

describe('settingsApi 共有の表示設定', () => {
  it('取得は GET /settings/shared-visibility', async () => {
    await expect(settingsApi.getSharedVisibilitySetting()).resolves.toEqual({
      bookmarkLists: true,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    expect(String(mockApiFetch.mock.calls[0][0])).toBe('/api/settings/shared-visibility');
  });

  it('保存は PUT で全欄を JSON で送る', async () => {
    await settingsApi.putSharedVisibilitySetting({
      bookmarkLists: false,
      contentLists: true,
      playlists: true,
      dashboards: true
    });
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/settings/shared-visibility');
    expect((init as RequestInit).method).toBe('PUT');
    expect((init as RequestInit).body).toBe(
      '{"bookmarkLists":false,"contentLists":true,"playlists":true,"dashboards":true}'
    );
  });

  it('失敗（ok=false）は例外にする', async () => {
    mockApiFetch.mockResolvedValue(res({}, false));
    await expect(settingsApi.getSharedVisibilitySetting()).rejects.toThrow();
    await expect(
      settingsApi.putSharedVisibilitySetting({
        bookmarkLists: true,
        contentLists: true,
        playlists: true,
        dashboards: true
      })
    ).rejects.toThrow();
  });
});
