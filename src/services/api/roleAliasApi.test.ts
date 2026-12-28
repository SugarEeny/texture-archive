import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { roleAliasApi } from './roleAliasApi';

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

const alias = {
  id: 5,
  platformId: 1,
  platform: 'サイトA',
  sourceRole: 'イラスト',
  creatorTypeId: 'illust',
  creatorType: 'イラスト'
};

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(okJson(alias));
});

describe('getRoleAliases', () => {
  it('platformId 無しなら全件の URL を叩く', async () => {
    mockApiFetch.mockResolvedValue(okJson([alias]));
    await expect(roleAliasApi.getRoleAliases()).resolves.toEqual([alias]);
    expect(lastCall().url).toBe('/api/role-aliases');
  });

  it('platformId を渡すとクエリで絞る', async () => {
    mockApiFetch.mockResolvedValue(okJson([]));
    await roleAliasApi.getRoleAliases(3);
    expect(lastCall().url).toBe('/api/role-aliases?platformId=3');
  });
});

describe('createRoleAlias', () => {
  it('POST で鍵と寄せ先を送る', async () => {
    const input = { platformId: 1, sourceRole: 'イラスト', creatorTypeId: 'illust' };
    await expect(roleAliasApi.createRoleAlias(input)).resolves.toEqual(alias);
    const { url, init } = lastCall();
    expect(url).toBe('/api/role-aliases');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual(input);
  });

  it('同じ鍵の 409 は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '同じ表記の対応が既にあります' }));
    await expect(
      roleAliasApi.createRoleAlias({
        platformId: 1,
        sourceRole: 'イラスト',
        creatorTypeId: 'illust'
      })
    ).rejects.toMatchObject({ status: 409, message: '同じ表記の対応が既にあります' });
  });
});

describe('updateRoleAlias', () => {
  // platformId は変更不可（サーバは含めると 400）。クライアントは渡された項目だけを載せる
  it('PUT で渡した項目だけを送る', async () => {
    await roleAliasApi.updateRoleAlias(5, { creatorTypeId: 'scenario' });
    const { url, init } = lastCall();
    expect(url).toBe('/api/role-aliases/5');
    expect(init?.method).toBe('PUT');
    expect(bodyOf()).toEqual({ creatorTypeId: 'scenario' });
  });

  it('404 は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '対応が見つかりません' }));
    await expect(roleAliasApi.updateRoleAlias(99, { sourceRole: 'x' })).rejects.toMatchObject({
      status: 404,
      message: '対応が見つかりません'
    });
  });
});

describe('deleteRoleAlias', () => {
  it('DELETE を投げる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ success: true }));
    await roleAliasApi.deleteRoleAlias(5);
    const { url, init } = lastCall();
    expect(url).toBe('/api/role-aliases/5');
    expect(init?.method).toBe('DELETE');
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    const err = await roleAliasApi.deleteRoleAlias(5).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('役割の対応の削除に失敗しました');
  });
});
