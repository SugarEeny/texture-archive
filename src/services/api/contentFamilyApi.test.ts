import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { contentFamilyApi } from './contentFamilyApi';
import { api } from '../api';

const mockApiFetch = vi.mocked(apiFetch);

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('contentFamilyApi.promoteContent', () => {
  it('POST /api/contents/:id/promote を呼び、結果をそのまま返す', async () => {
    const body = { mainId: 7, previousMainId: 3, rewrittenArticles: 2, failedArticleIds: [9] };
    mockApiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => body } as Response);

    await expect(contentFamilyApi.promoteContent(7)).resolves.toEqual(body);

    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/contents/7/promote');
    expect((init as RequestInit).method).toBe('POST');
  });

  it('失敗はサーバーの error 文言を持つ ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: '実体の貸し借りがある作品は入れ替えられません' })
    } as Response);

    const err = await contentFamilyApi.promoteContent(7).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
    expect((err as ApiError).message).toBe('実体の貸し借りがある作品は入れ替えられません');
  });

  it('api に展開されている', () => {
    expect(api.promoteContent).toBe(contentFamilyApi.promoteContent);
  });
});
