import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { tagCatalogApi, TagRedirectedError } from './tagCatalogApi';

const mockApiFetch = vi.mocked(apiFetch);

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue({ ok: true, status: 200, json: async () => [] } as Response);
});

describe('tagCatalogApi', () => {
  it('getTagOverview は GET /tags/overview', async () => {
    await tagCatalogApi.getTagOverview();
    expect(mockApiFetch).toHaveBeenCalledWith('/api/tags/overview');
  });

  it('getTagProfile は GET /tags/:id/profile', async () => {
    await tagCatalogApi.getTagProfile(5);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/tags/5/profile');
  });

  it('getTagIconCandidates は GET /tags/:id/icon-candidates', async () => {
    await tagCatalogApi.getTagIconCandidates(5);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/tags/5/icon-candidates');
  });

  // 統合・分割で消えたタグの古い URL を、ページ側が引き継ぎ先へ辿れるようにする
  it('getTagProfile は 404 の本体に redirect があれば TagRedirectedError を投げる', async () => {
    const redirect = { fromTitle: '佐藤', to: [{ id: 2, title: '佐藤太郎' }] };
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: 'タグが見つかりません', redirect })
    } as Response);
    const err = await tagCatalogApi.getTagProfile(9).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TagRedirectedError);
    expect((err as TagRedirectedError).redirect).toEqual(redirect);
  });

  it('getTagProfile は redirect の無い 404 なら普通のエラー', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: 'タグが見つかりません' })
    } as Response);
    const err = await tagCatalogApi.getTagProfile(9).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(TagRedirectedError);
  });

  it('失敗時は throw する', async () => {
    mockApiFetch.mockResolvedValue({ ok: false, status: 500 } as Response);
    await expect(tagCatalogApi.getTagOverview()).rejects.toThrow();
  });
});
