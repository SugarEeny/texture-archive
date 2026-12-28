import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { termAliasApi } from './termAliasApi';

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
  kind: 'workFormat' as const,
  sourceTerm: 'コミック',
  targetId: 'manga',
  target: '漫画'
};

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(okJson(alias));
});

describe('getTermAliases', () => {
  it('パラメータ無しなら全件の URL を叩く', async () => {
    mockApiFetch.mockResolvedValue(okJson([alias]));
    await expect(termAliasApi.getTermAliases()).resolves.toEqual([alias]);
    expect(lastCall().url).toBe('/api/term-aliases');
  });

  it('kind と platformId を渡すとクエリで絞る', async () => {
    mockApiFetch.mockResolvedValue(okJson([]));
    await termAliasApi.getTermAliases({ kind: 'ageRating', platformId: 3 });
    expect(lastCall().url).toBe('/api/term-aliases?kind=ageRating&platformId=3');
  });

  it('kind だけ渡せばそれだけクエリに載る', async () => {
    mockApiFetch.mockResolvedValue(okJson([]));
    await termAliasApi.getTermAliases({ kind: 'workFormat' });
    expect(lastCall().url).toBe('/api/term-aliases?kind=workFormat');
  });
});

describe('createTermAlias', () => {
  it('POST で鍵と寄せ先を送る', async () => {
    const input = {
      platformId: 1,
      kind: 'workFormat' as const,
      sourceTerm: 'コミック',
      targetId: 'manga'
    };
    await expect(termAliasApi.createTermAlias(input)).resolves.toEqual(alias);
    const { url, init } = lastCall();
    expect(url).toBe('/api/term-aliases');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual(input);
  });

  it('同じ鍵の 409 は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '同じ表記の対応が既にあります' }));
    await expect(
      termAliasApi.createTermAlias({
        platformId: 1,
        kind: 'workFormat',
        sourceTerm: 'コミック',
        targetId: 'manga'
      })
    ).rejects.toMatchObject({ status: 409, message: '同じ表記の対応が既にあります' });
  });
});

describe('updateTermAlias', () => {
  // platformId / kind は変更不可（サーバは含めると 400）。クライアントは渡された項目だけを載せる
  it('PUT で渡した項目だけを送る', async () => {
    await termAliasApi.updateTermAlias(5, { targetId: 'cg' });
    const { url, init } = lastCall();
    expect(url).toBe('/api/term-aliases/5');
    expect(init?.method).toBe('PUT');
    expect(bodyOf()).toEqual({ targetId: 'cg' });
  });

  it('404 は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '対応が見つかりません' }));
    await expect(termAliasApi.updateTermAlias(99, { sourceTerm: 'x' })).rejects.toMatchObject({
      status: 404,
      message: '対応が見つかりません'
    });
  });
});

describe('deleteTermAlias', () => {
  it('DELETE を投げる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ success: true }));
    await termAliasApi.deleteTermAlias(5);
    const { url, init } = lastCall();
    expect(url).toBe('/api/term-aliases/5');
    expect(init?.method).toBe('DELETE');
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    const err = await termAliasApi.deleteTermAlias(5).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('用語の対応の削除に失敗しました');
  });
});

describe('rememberTermAliases', () => {
  it('POST /term-aliases/remember へ items を送り、results を剥がして返す', async () => {
    const items = [
      { platformId: 1, kind: 'workFormat' as const, sourceTerm: 'コミック', targetId: 'manga' }
    ];
    const results = [{ ...items[0], outcome: 'created' as const }];
    mockApiFetch.mockResolvedValue(okJson({ results }));

    await expect(termAliasApi.rememberTermAliases(items)).resolves.toEqual(results);
    const { url, init } = lastCall();
    expect(url).toBe('/api/term-aliases/remember');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual({ items });
  });
});
