import { describe, it, expect, vi, beforeEach } from 'vitest';
import { relationsApi } from './relationsApi';
import { apiFetch } from '../apiFetch';

vi.mock('../apiFetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../apiFetch')>()),
  apiFetch: vi.fn()
}));

const fetchMock = vi.mocked(apiFetch);
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
});

describe('relationsApi', () => {
  const payload = { relations: [], nextWork: null };

  it('追加は POST する', async () => {
    fetchMock.mockResolvedValue(ok(payload, 201));
    const input = { role: 'sequel' as const, partnerContentId: 3 };
    await expect(relationsApi.addRelation(1, input)).resolves.toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith('/api/contents/1/relations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
  });

  it('変更は PATCH する', async () => {
    fetchMock.mockResolvedValue(ok(payload));
    await relationsApi.updateRelation(1, 5, { note: 'x' });
    expect(fetchMock).toHaveBeenCalledWith('/api/contents/1/relations/5', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'x' })
    });
  });

  it('解除は DELETE する', async () => {
    fetchMock.mockResolvedValue(ok(payload));
    await relationsApi.removeRelation(1, 5);
    expect(fetchMock).toHaveBeenCalledWith('/api/contents/1/relations/5', { method: 'DELETE' });
  });

  it('URL 一致は url を符号化して引き、matches を返す', async () => {
    fetchMock.mockResolvedValue(ok({ matches: [{ id: 2 }] }));
    await expect(relationsApi.findUrlMatches('https://a.test/?p=1&q=2')).resolves.toEqual([
      { id: 2 }
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/relation-url-matches?url=https%3A%2F%2Fa.test%2F%3Fp%3D1%26q%3D2'
    );
  });

  it('失敗はサーバのメッセージを持つ ApiError にする', async () => {
    fetchMock.mockResolvedValue(ok({ error: 'すでに関連付けています' }, 409));
    await expect(
      relationsApi.addRelation(1, { role: 'related', partnerContentId: 2 })
    ).rejects.toMatchObject({ status: 409, message: 'すでに関連付けています' });
  });
});
