import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { inboxCreatorsApi } from './inboxCreatorsApi';
import type { CreatorConfirmRequest } from './inboxCreatorsApi';

const mockApiFetch = vi.mocked(apiFetch);

const okJson = (body: unknown): Response =>
  ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;
const errJson = (status: number, body: unknown): Response =>
  ({ ok: false, status, json: () => Promise.resolve(body) }) as Response;

function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('inboxCreatorsApi.getInboxCreators', () => {
  it('GET /api/inbox/creators で一覧を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ items: [] }));
    expect(await inboxCreatorsApi.getInboxCreators()).toEqual({ items: [] });
    expect(lastCall().url).toBe('/api/inbox/creators');
    expect(lastCall().init?.method).toBeUndefined();
  });

  it('失敗は ApiError（サーバーの文言を引き継ぐ）', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '権限がありません' }));
    await expect(inboxCreatorsApi.getInboxCreators()).rejects.toMatchObject({
      status: 403,
      message: '権限がありません'
    });
  });
});

describe('inboxCreatorsApi.getInboxCreatorProfile', () => {
  it('creatorId なしはクエリを付けない', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));
    await inboxCreatorsApi.getInboxCreatorProfile(5, null);
    expect(lastCall().url).toBe('/api/inbox/creator-profiles/5');
  });

  it('creatorId ありは ?creatorId=N を付ける', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));
    await inboxCreatorsApi.getInboxCreatorProfile(5, 9);
    expect(lastCall().url).toBe('/api/inbox/creator-profiles/5?creatorId=9');
  });

  it('404 は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: 'ありません' }));
    await expect(inboxCreatorsApi.getInboxCreatorProfile(5, null)).rejects.toMatchObject({
      status: 404,
      message: 'ありません'
    });
  });
});

describe('inboxCreatorsApi.confirmInboxCreator', () => {
  const req = { platformId: 1, externalId: 'a/b', creatorId: 7 } as CreatorConfirmRequest;

  it('POST /api/inbox/creators/confirm に JSON で送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ outcome: 'created' }));
    expect(await inboxCreatorsApi.confirmInboxCreator(req)).toEqual({ outcome: 'created' });
    expect(lastCall().url).toBe('/api/inbox/creators/confirm');
    expect(lastCall().init?.method).toBe('POST');
    expect(JSON.parse(String(lastCall().init?.body))).toEqual(req);
  });

  it('失敗は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(400, { error: '不正です' }));
    await expect(inboxCreatorsApi.confirmInboxCreator(req)).rejects.toMatchObject({
      status: 400,
      message: '不正です'
    });
  });
});

describe('inboxCreatorsApi.deleteInboxCreator', () => {
  const req = { platformId: 1, externalId: 'a/b' };

  it('POST /api/inbox/creators/delete に JSON で送り、消えた件数を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ plans: 2, profiles: 1 }));
    expect(await inboxCreatorsApi.deleteInboxCreator(req)).toEqual({ plans: 2, profiles: 1 });
    expect(lastCall().url).toBe('/api/inbox/creators/delete');
    expect(lastCall().init?.method).toBe('POST');
    expect(JSON.parse(String(lastCall().init?.body))).toEqual(req);
  });

  it('文言が無い失敗は既定の文言', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(inboxCreatorsApi.deleteInboxCreator(req)).rejects.toMatchObject({
      message: 'プラン・プロフィールの削除に失敗しました'
    });
  });
});
