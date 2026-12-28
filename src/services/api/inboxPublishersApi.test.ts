import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { inboxPublishersApi } from './inboxPublishersApi';

const mockApiFetch = vi.mocked(apiFetch);

const okJson = (body: unknown): Response =>
  ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;
const errJson = (status: number, body: unknown): Response =>
  ({ ok: false, status, json: () => Promise.resolve(body) }) as Response;

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('inboxPublishersApi.getInboxPublishers', () => {
  it('GET /api/inbox/publishers で一覧を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ items: [] }));
    expect(await inboxPublishersApi.getInboxPublishers()).toEqual({ items: [] });
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/inbox/publishers');
    expect((init as RequestInit | undefined)?.method).toBeUndefined();
  });

  it('失敗はサーバーの文言を引き継ぐ', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '権限がありません' }));
    await expect(inboxPublishersApi.getInboxPublishers()).rejects.toMatchObject({
      status: 403,
      message: '権限がありません'
    });
  });

  it('文言が無い失敗は既定の文言', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(inboxPublishersApi.getInboxPublishers()).rejects.toMatchObject({
      message: 'パブリッシャーの取り込み一覧の取得に失敗しました'
    });
  });
});

describe('inboxPublishersApi.deletePublisherProfile', () => {
  it('DELETE /api/inbox/publisher-profiles/:id で消し、deleted を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deleted: 1 }));
    expect(await inboxPublishersApi.deletePublisherProfile(5)).toEqual({ deleted: 1 });
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/inbox/publisher-profiles/5');
    expect((init as RequestInit | undefined)?.method).toBe('DELETE');
  });

  it('文言が無い失敗は既定の文言', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(inboxPublishersApi.deletePublisherProfile(5)).rejects.toMatchObject({
      message: 'プロフィールの削除に失敗しました'
    });
  });
});

describe('inboxPublishersApi.deletePublisherProfiles', () => {
  it('POST /api/inbox/publisher-profiles/batch-delete に ids を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deleted: 2 }));
    expect(await inboxPublishersApi.deletePublisherProfiles([1, 2])).toEqual({ deleted: 2 });
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(String(url)).toBe('/api/inbox/publisher-profiles/batch-delete');
    expect((init as RequestInit | undefined)?.method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ ids: [1, 2] });
  });

  it('上限を超えると分割して複数回投げ、deleted を合算する', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => i + 1);
    mockApiFetch.mockResolvedValueOnce(okJson({ deleted: 500 }));
    mockApiFetch.mockResolvedValueOnce(okJson({ deleted: 1 }));
    expect(await inboxPublishersApi.deletePublisherProfiles(ids)).toEqual({ deleted: 501 });
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });

  it('文言が無い失敗は既定の文言', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(inboxPublishersApi.deletePublisherProfiles([1])).rejects.toMatchObject({
      message: 'プロフィールの一括削除に失敗しました'
    });
  });
});
