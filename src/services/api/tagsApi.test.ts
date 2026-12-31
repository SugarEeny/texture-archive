import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { tagsApi } from './tagsApi';

const respond = (status: number, body: unknown) =>
  vi
    .mocked(apiFetch)
    .mockResolvedValue({ ok: status < 400, status, json: async () => body } as Response);

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
});

describe('tagsApi の一覧の取得', () => {
  // 失敗の本文（{ error }）を一覧として返すと、全画面で使うタグの Context に入り、作品一覧まで落ちる
  it.each(['getAllTags', 'getTagCategories'] as const)(
    '%s は、失敗の本文を一覧として返さずに投げる',
    async (name) => {
      respond(500, { error: 'サーバーエラー' });
      await expect(tagsApi[name]()).rejects.toThrow('取得に失敗しました');
    }
  );

  it.each(['getAllTags', 'getTagCategories'] as const)(
    '%s は、成功なら一覧を返す',
    async (name) => {
      respond(200, []);
      await expect(tagsApi[name]()).resolves.toEqual([]);
    }
  );
});
