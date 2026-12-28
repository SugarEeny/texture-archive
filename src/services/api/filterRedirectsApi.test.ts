import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import { filterRedirectsApi } from './filterRedirectsApi';

const mockApiFetch = vi.mocked(apiFetch);

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getFilterRedirects', () => {
  it('tag / pid をカンマ区切りで渡し、応答をそのまま返す', async () => {
    const body = { tags: [], platforms: [] };
    mockApiFetch.mockResolvedValue(jsonResponse(body));

    const res = await filterRedirectsApi.getFilterRedirects({ tagIds: [1, 2], platformIds: [5] });

    expect(String(mockApiFetch.mock.calls[0][0])).toBe(
      '/api/contents/filter-redirects?tag=1%2C2&pid=5'
    );
    expect(res).toEqual(body);
  });

  it('空の側はクエリに付けない', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse({ tags: [], platforms: [] }));

    await filterRedirectsApi.getFilterRedirects({ tagIds: [], platformIds: [5] });

    expect(String(mockApiFetch.mock.calls[0][0])).toBe('/api/contents/filter-redirects?pid=5');
  });

  it('失敗応答は throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse({}, false));

    await expect(
      filterRedirectsApi.getFilterRedirects({ tagIds: [1], platformIds: [] })
    ).rejects.toThrow();
  });
});
