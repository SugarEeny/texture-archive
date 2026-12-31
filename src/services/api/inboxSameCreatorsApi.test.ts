import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { inboxSameCreatorsApi } from './inboxSameCreatorsApi';

const mockApiFetch = vi.mocked(apiFetch);
const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('inboxSameCreatorsApi', () => {
  it('組と「別の人」にした組を読む', async () => {
    const body = { groups: [], separated: [] };
    mockApiFetch.mockResolvedValue(response(200, body));
    expect(await inboxSameCreatorsApi.getSameCreators()).toEqual(body);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/inbox/creators/same');
  });

  it('「別の人」と決める相手を送り、失敗はサーバーの文言で投げる', async () => {
    mockApiFetch.mockResolvedValueOnce(response(200, { success: true }));
    await inboxSameCreatorsApi.separateCreators({ creatorIds: [1, 2], separate: true });
    const [url, init] = mockApiFetch.mock.calls[0]!;
    expect(url).toBe('/api/inbox/creators/separate');
    expect(JSON.parse(String(init?.body))).toEqual({ creatorIds: [1, 2], separate: true });

    mockApiFetch.mockResolvedValueOnce(response(404, { error: 'クリエイターが見つかりません' }));
    await expect(
      inboxSameCreatorsApi.separateCreators({ creatorIds: [1, 9], separate: true })
    ).rejects.toMatchObject({ status: 404, message: 'クリエイターが見つかりません' });
  });
});
