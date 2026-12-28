import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ApiError } from '../apiFetch';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { contentsApi } from './contentsApi';

const mockFetch = vi.mocked(apiFetch);

function okResponse(): Response {
  return { ok: true, status: 200, json: async () => ({}) } as unknown as Response;
}

function errorResponse(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as unknown as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('contentsApi.deletePriceRecord', () => {
  it('作品 id と記録 id を並べた DELETE を投げる', async () => {
    mockFetch.mockResolvedValue(okResponse());

    await contentsApi.deletePriceRecord(12, 'ckrec1');

    expect(mockFetch).toHaveBeenCalledWith('/api/contents/12/price-records/ckrec1', {
      method: 'DELETE'
    });
  });

  it('失敗したらサーバーの文言を載せた ApiError を投げる', async () => {
    mockFetch.mockResolvedValue(errorResponse(404, { error: '価格記録が見つかりません' }));

    await expect(contentsApi.deletePriceRecord(12, 'ckrec1')).rejects.toThrow(
      '価格記録が見つかりません'
    );
  });

  it('status を持った ApiError にする（呼び出し側が 404 を見分けられる）', async () => {
    mockFetch.mockResolvedValue(errorResponse(404, {}));

    await expect(contentsApi.deletePriceRecord(12, 'ckrec1')).rejects.toMatchObject({
      status: 404
    });
    await expect(contentsApi.deletePriceRecord(12, 'ckrec1')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('contentsApi.getContent', () => {
  // 処理中の作品はサーバーが 409 で止める。詳細ページはこの message をそのまま出す
  it('409 + {error} のとき、その文言で reject する', async () => {
    mockFetch.mockResolvedValue(errorResponse(409, { error: 'アップロード中のため開けません' }));

    await expect(contentsApi.getContent(3)).rejects.toMatchObject({
      status: 409,
      message: 'アップロード中のため開けません'
    });
  });

  it('本文が JSON でない 500 のとき、従来の文言で reject する', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      }
    } as unknown as Response);

    await expect(contentsApi.getContent(3)).rejects.toThrow('作品の取得に失敗しました');
  });
});

describe('contentsApi 曲単体のしおり・曲単位の注釈', () => {
  it('addTrackBookmark は kind: file と fileIndex を POST する', async () => {
    mockFetch.mockResolvedValue(okResponse());

    await contentsApi.addTrackBookmark(5, 2);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/contents/5/bookmarks');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ kind: 'file', fileIndex: 2 });
  });

  it('saveMomentAnnotation は positionMs に file を受け、/:fileIndex/file へ PUT する', async () => {
    mockFetch.mockResolvedValue(okResponse());

    await contentsApi.saveMomentAnnotation(5, 2, 'file', { score: 3 });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/contents/5/moment-annotations/2/file');
    expect(init?.method).toBe('PUT');
  });
});

// 以前は失敗を握りつぶしており、断られても画面は「消えた」ように振る舞っていた
describe('contentsApi の削除（ゴミ箱移動 / 完全削除）', () => {
  const calls = [
    ['softDeleteContent', () => contentsApi.softDeleteContent(1)],
    ['softDeleteContents', () => contentsApi.softDeleteContents([1, 2])],
    ['permanentDeleteContent', () => contentsApi.permanentDeleteContent(1)],
    ['permanentDeleteContents', () => contentsApi.permanentDeleteContents([1, 2])]
  ] as const;

  for (const [name, call] of calls) {
    it(`${name}: 断られたら 409 と作品の一覧を載せた ApiError を投げる`, async () => {
      mockFetch.mockResolvedValue(
        errorResponse(409, { error: '削除できません', uploading: [{ id: 1, title: 'A' }] })
      );
      const err = await call().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(409);
      expect((err as ApiError).message).toBe('削除できません');
      expect((err as ApiError).detail).toEqual({ uploading: [{ id: 1, title: 'A' }] });
    });

    it(`${name}: 成功なら解決する`, async () => {
      mockFetch.mockResolvedValue(okResponse());
      await expect(call()).resolves.toBeUndefined();
    });
  }
});
