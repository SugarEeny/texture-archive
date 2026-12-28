import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { entityMergeApi } from './entityMergeApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown, status = 200): Response {
  return { ok: true, status, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}
function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}
const bodyOf = () => JSON.parse(String(lastCall().init?.body));

const preview = {
  from: { id: 1, name: 'やまだ太郎', distinguishingText: null },
  to: { id: 2, name: '山田太郎', distinguishingText: null },
  finalName: '山田太郎',
  newAliases: ['やまだ太郎'],
  counts: { contents: 3, favorites: 1, links: 2, plans: 0, aliases: 0 }
};

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(okJson(preview));
});

describe('previewEntityMerge', () => {
  it.each([
    ['creator', 'creators'],
    ['publisher', 'publishers'],
    ['series', 'series']
  ] as const)('%s は /%s/merge/preview を POST する', async (kind, segment) => {
    const body = { fromId: 1, toId: 2, keepName: 'to' as const };
    await expect(entityMergeApi.previewEntityMerge(kind, body)).resolves.toEqual(preview);
    const { url, init } = lastCall();
    expect(url).toBe(`/api/${segment}/merge/preview`);
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual(body);
  });

  it('409（同名衝突）は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '同じ名前の購読プラン「ベーシック」が両方にあります' })
    );
    await expect(
      entityMergeApi.previewEntityMerge('creator', { fromId: 1, toId: 2, keepName: 'to' })
    ).rejects.toMatchObject({
      status: 409,
      message: '同じ名前の購読プラン「ベーシック」が両方にあります'
    });
  });

  it('400（issues 付き）は detail に issues を載せる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(400, { error: '統合の入力値が不正です', issues: [{ message: '不正です' }] })
    );
    const err = await entityMergeApi
      .previewEntityMerge('series', { fromId: 1, toId: 1, keepName: 'to' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(400);
    expect((err as ApiError).detail).toEqual({ issues: [{ message: '不正です' }] });
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    const err = await entityMergeApi
      .previewEntityMerge('publisher', { fromId: 1, toId: 2, keepName: 'to' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('統合の下見に失敗しました');
  });
});

describe('applyEntityMerge', () => {
  it.each([
    ['creator', 'creators'],
    ['publisher', 'publishers'],
    ['series', 'series']
  ] as const)('%s は /%s/merge を POST する', async (kind, segment) => {
    const body = { fromId: 1, toId: 2, keepName: 'from' as const };
    await expect(entityMergeApi.applyEntityMerge(kind, body)).resolves.toEqual(preview);
    const { url, init } = lastCall();
    expect(url).toBe(`/api/${segment}/merge`);
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual(body);
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    const err = await entityMergeApi
      .applyEntityMerge('creator', { fromId: 1, toId: 2, keepName: 'to' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('統合に失敗しました');
  });
});
