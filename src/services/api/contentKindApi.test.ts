import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { contentKindApi } from './contentKindApi';
import { api } from '../api';

const mockApiFetch = vi.mocked(apiFetch);

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('contentKindApi.changeContentKind', () => {
  it('POST /api/contents/:id/kind へボディを JSON で送り、結果を返す', async () => {
    const res = { id: 5, platformType: 'purchase' };
    mockApiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => res } as Response);
    const body = { to: 'purchase', owner: { author: { id: 1 } } } as const;

    await expect(contentKindApi.changeContentKind(5, body)).resolves.toEqual(res);

    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/contents/5/kind');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual(body);
  });

  it('失敗はサーバーの error 文言を持つ ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: '作者を入れてください' })
    } as Response);

    const err = await contentKindApi
      .changeContentKind(5, { to: 'social_media', author: { name: '' } })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('作者を入れてください');
  });

  it('api に展開されている', () => {
    expect(api.changeContentKind).toBe(contentKindApi.changeContentKind);
  });
});
