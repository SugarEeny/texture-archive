import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { inboxPlansApi } from './inboxPlansApi';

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

describe('inboxPlansApi.confirmPlanCreator', () => {
  const req = { platformId: 1, creatorExternalId: 'a/b c', creatorId: 7 };

  it('POST /api/inbox/plans/confirm に JSON で送る', async () => {
    const res = {
      outcome: 'created',
      plans: { created: 1, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
      banners: { written: 0, failed: 0 }
    };
    mockApiFetch.mockResolvedValue(okJson(res));
    expect(await inboxPlansApi.confirmPlanCreator(req)).toEqual(res);
    expect(lastCall().url).toBe('/api/inbox/plans/confirm');
    expect(lastCall().init?.method).toBe('POST');
    expect(JSON.parse(String(lastCall().init?.body))).toEqual(req);
  });

  it('404 は ApiError（サーバーの文言を引き継ぐ）', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '届いたプランがありません' }));
    await expect(inboxPlansApi.confirmPlanCreator(req)).rejects.toMatchObject({
      status: 404,
      message: '届いたプランがありません'
    });
  });
});

describe('inboxPlansApi.getInboxCounts', () => {
  it('GET /api/inbox/counts で件数を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ metadata: 1, creators: 5, publishers: 0 }));
    expect(await inboxPlansApi.getInboxCounts()).toEqual({
      metadata: 1,
      creators: 5,
      publishers: 0
    });
    expect(lastCall().url).toBe('/api/inbox/counts');
  });

  it('失敗は ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, { error: 'x' }));
    await expect(inboxPlansApi.getInboxCounts()).rejects.toMatchObject({ status: 500 });
  });
});
