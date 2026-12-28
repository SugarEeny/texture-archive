import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { articleBodyApi } from './articleBodyApi';

const mockApiFetch = vi.mocked(apiFetch);
const res = (status: number, body: unknown = {}, text = ''): Response =>
  ({ ok: status < 400, status, json: async () => body, text: async () => text }) as Response;

beforeEach(() => {
  mockApiFetch.mockReset();
});

const lastCall = () => {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
};

describe('articleBodyApi', () => {
  it('getArticleBody: 本文を text で返し、404 は null、他の失敗は投げる', async () => {
    mockApiFetch.mockResolvedValueOnce(res(200, {}, '# 本文'));
    await expect(articleBodyApi.getArticleBody(5)).resolves.toBe('# 本文');
    expect(lastCall().url).toBe('/api/contents/5/document/file?fileIndex=0');
    mockApiFetch.mockResolvedValueOnce(res(404));
    await expect(articleBodyApi.getArticleBody(5)).resolves.toBeNull();
    mockApiFetch.mockResolvedValueOnce(res(500));
    await expect(articleBodyApi.getArticleBody(5)).rejects.toBeInstanceOf(ApiError);
  });

  it('saveArticleBody: PUT /contents/:id/article に body を送る', async () => {
    mockApiFetch.mockResolvedValue(res(200));
    await articleBodyApi.saveArticleBody(5, '本文');
    const { url, init } = lastCall();
    expect(url).toBe('/api/contents/5/article');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual({ body: '本文' });
  });

  it('saveArticleBody: collectedId を渡したときだけ body に載せる', async () => {
    mockApiFetch.mockResolvedValue(res(200));
    await articleBodyApi.saveArticleBody(5, '本文', 12);
    expect(JSON.parse(lastCall().init?.body as string)).toEqual({ body: '本文', collectedId: 12 });
  });

  it('createArticleVariant: contentTypeId=article を足して POST し、id を返す', async () => {
    mockApiFetch.mockResolvedValue(res(201, { id: 9 }));
    await expect(
      articleBodyApi.createArticleVariant(5, { body: 'b', label: 'L', collectedId: 3 })
    ).resolves.toEqual({ id: 9 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/contents/5/variants');
    expect(JSON.parse(init?.body as string)).toEqual({
      contentTypeId: 'article',
      body: 'b',
      label: 'L',
      collectedId: 3
    });
  });

  it('updateArticleMeta / deleteArticleVariant: 失敗はサーバーのメッセージで投げる', async () => {
    mockApiFetch.mockResolvedValueOnce(res(400, { error: '不正です' }));
    await expect(articleBodyApi.updateArticleMeta(5, { label: 'x' })).rejects.toThrow('不正です');
    mockApiFetch.mockReset().mockResolvedValue(res(200));
    await articleBodyApi.deleteArticleVariant(5);
    const { url, init } = lastCall();
    expect(url).toBe('/api/contents/5/permanent');
    expect(init?.method).toBe('DELETE');
    mockApiFetch.mockResolvedValueOnce(res(500));
    await expect(articleBodyApi.deleteArticleVariant(5)).rejects.toBeInstanceOf(ApiError);
  });
});
