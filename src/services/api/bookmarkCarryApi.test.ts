import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { bookmarkCarryApi } from './bookmarkCarryApi';
import { api } from '../api';

const mockApiFetch = vi.mocked(apiFetch);
const BODY = { slots: [{ contentId: 5, keep: null, newFiles: [{ name: 'a.png' }] }] };

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('bookmarkCarryApi.getBookmarkCarryPreview', () => {
  it('POST /api/contents/:id/bookmark-carry-preview へボディを JSON で送り、結果を返す', async () => {
    const res = {
      items: [],
      counts: { keep: 1, match: 0, delete: 0 },
      others: { keep: 0, match: 0, delete: 0 }
    };
    mockApiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => res } as Response);

    await expect(bookmarkCarryApi.getBookmarkCarryPreview(5, BODY)).resolves.toEqual(res);

    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/contents/5/bookmark-carry-preview');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual(BODY);
  });

  it('失敗はサーバーの error 文言を持つ ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: '作品が見つかりません' })
    } as Response);
    const err = await bookmarkCarryApi.getBookmarkCarryPreview(5, BODY).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('作品が見つかりません');
  });

  it('api に展開されている', () => {
    expect(api.getBookmarkCarryPreview).toBe(bookmarkCarryApi.getBookmarkCarryPreview);
  });
});
