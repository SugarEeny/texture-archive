import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api, registerPageVersion } from './api';
import { apiFetch } from './apiFetch';

// ApiError は実体を残す（toApiError が `new ApiError(...)` するため。丸ごと差し替えると
// 「"ApiError" export is defined on the mock」エラーになり、非 2xx 系のテストが偽陽性で通る）
vi.mock('./apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./apiFetch')>();
  return {
    ...actual,
    apiFetch: vi.fn()
  };
});

const mockApiFetch = vi.mocked(apiFetch);

describe('api.getContentPageUrl', () => {
  it('q 省略 → クエリなし', () => {
    expect(api.getContentPageUrl(123, 5)).toBe('/api/contents/123/page/5');
  });
  it('q="original" → クエリなし（original は省略）', () => {
    expect(api.getContentPageUrl(123, 5, 'original')).toBe('/api/contents/123/page/5');
  });
  it('q="light" → ?q=light を付与', () => {
    expect(api.getContentPageUrl(123, 5, 'light')).toBe('/api/contents/123/page/5?q=light');
  });
  it('id=0 / n=1 でも正しい URL を返す', () => {
    expect(api.getContentPageUrl(0, 1)).toBe('/api/contents/0/page/1');
  });
  it('大きな n でも崩れない', () => {
    expect(api.getContentPageUrl(7, 9999)).toBe('/api/contents/7/page/9999');
  });
});

describe('registerPageVersion / getContentPageUrl キャッシュバスト', () => {
  it('未登録の ID は v パラメータなし（後方互換）', () => {
    // ID 500 は他テストで使われていない
    expect(api.getContentPageUrl(500, 3, 'light')).toBe('/api/contents/500/page/3?q=light');
  });

  it('registerPageVersion 後は v=<ms> が付与される', () => {
    const updatedAt = '2026-06-12T00:00:00.000Z';
    const ms = String(Date.parse(updatedAt)); // '1749686400000'
    registerPageVersion(501, updatedAt);
    expect(api.getContentPageUrl(501, 3, 'light')).toBe(`/api/contents/501/page/3?q=light&v=${ms}`);
  });

  it('q 省略時は ?v=<ms> のみ', () => {
    registerPageVersion(502, '2026-06-12T00:00:00.000Z');
    const ms = String(Date.parse('2026-06-12T00:00:00.000Z'));
    expect(api.getContentPageUrl(502, 1)).toBe(`/api/contents/502/page/1?v=${ms}`);
  });

  it('updatedAt が更新されると v が変わる（finalize 後キャッシュ破棄）', () => {
    registerPageVersion(503, '2026-06-12T00:00:00.000Z');
    const v1 = api.getContentPageUrl(503, 1);
    registerPageVersion(503, '2026-06-13T00:00:00.000Z');
    const v2 = api.getContentPageUrl(503, 1);
    expect(v1).not.toBe(v2);
    expect(v2).toContain(`v=${String(Date.parse('2026-06-13T00:00:00.000Z'))}`);
  });
});

describe('getVideoPlayback version キャッシュバスト', () => {
  beforeEach(() => {
    mockApiFetch.mockClear();
    mockApiFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ mode: 'direct', url: '/video/file?fileIndex=0' })
    } as Response);
  });

  it('version 指定時は v=<ms> がリクエスト URL に含まれる', async () => {
    const updatedAt = '2026-06-18T00:00:00.000Z';
    const ms = String(Date.parse(updatedAt));
    await api.getVideoPlayback(1, { version: updatedAt });
    const calledUrl = String(mockApiFetch.mock.calls[0]?.[0] ?? '');
    expect(calledUrl).toContain(`v=${ms}`);
  });

  it('version 未指定時は v パラメータなし', async () => {
    await api.getVideoPlayback(1);
    const calledUrl = String(mockApiFetch.mock.calls[0]?.[0] ?? '');
    expect(calledUrl).not.toContain('v=');
  });

  it('audioTrack 指定時は a=<N> がリクエスト URL に含まれる', async () => {
    await api.getVideoPlayback(1, { audioTrack: 1 });
    const calledUrl = String(mockApiFetch.mock.calls[0]?.[0] ?? '');
    expect(calledUrl).toContain('a=1');
  });

  it('audioTrack 未指定時は a パラメータなし', async () => {
    await api.getVideoPlayback(1);
    const calledUrl = String(mockApiFetch.mock.calls[0]?.[0] ?? '');
    expect(calledUrl).not.toContain('a=');
  });
});

describe('getVideoFrameUrl キャッシュバスト', () => {
  it('未登録 ID は v パラメータなし（後方互換）', () => {
    // ID 600 は他テストで使われていない
    expect(api.getVideoFrameUrl(600, 0, 3000)).toBe(
      '/api/contents/600/video/frame?fileIndex=0&t=3000'
    );
  });

  it('registerPageVersion 後は &v=<ms> が付与される', () => {
    const updatedAt = '2026-06-12T00:00:00.000Z';
    const ms = String(Date.parse(updatedAt));
    registerPageVersion(601, updatedAt);
    expect(api.getVideoFrameUrl(601, 2, 3000)).toBe(
      `/api/contents/601/video/frame?fileIndex=2&t=3000&v=${ms}`
    );
  });

  it('updatedAt が更新されると v が変わる（finalize 後キャッシュ破棄）', () => {
    registerPageVersion(602, '2026-06-12T00:00:00.000Z');
    const v1 = api.getVideoFrameUrl(602, 0, 3000);
    registerPageVersion(602, '2026-06-13T00:00:00.000Z');
    const v2 = api.getVideoFrameUrl(602, 0, 3000);
    expect(v1).not.toBe(v2);
    expect(v2).toContain(`v=${String(Date.parse('2026-06-13T00:00:00.000Z'))}`);
  });
});

describe('api メソッド網羅（characterization）', () => {
  it('ドメイン分割リファクタでメソッドが増減していない', () => {
    expect(Object.keys(api).sort()).toMatchSnapshot();
  });
});

describe('psd レイヤーの API', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
  });

  it('getPsdLayerThumbsUrl は stamp を v に載せる', () => {
    expect(api.getPsdLayerThumbsUrl(12, 3, '100-200-v1')).toBe(
      '/api/contents/12/page/3/layers/thumbs?v=100-200-v1'
    );
  });

  // f は正規形の符号化（サーバが正規形でない f を 400 にする）。集合の並びに依らない
  it('getPsdLayerCompositeUrl は反転集合を正規形で f に載せる', () => {
    const a = api.getPsdLayerCompositeUrl(12, 3, 's1', new Set([5, 0]));
    const b = api.getPsdLayerCompositeUrl(12, 3, 's1', new Set([0, 5]));
    expect(a).toBe(b);
    expect(a).toMatch(/^\/api\/contents\/12\/page\/3\/layers\/composite\?f=[A-Za-z0-9_-]+&v=s1$/);
  });

  it('getPsdLayers は signal を渡して木を取得する', async () => {
    const body = { stamp: 's1', nodeCount: 0, thumbs: { columns: 1 }, layers: [] };
    mockApiFetch.mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
    const controller = new AbortController();

    await expect(api.getPsdLayers(12, 3, controller.signal)).resolves.toEqual(body);
    expect(mockApiFetch).toHaveBeenCalledWith('/api/contents/12/page/3/layers', {
      signal: controller.signal
    });
  });

  it('getPsdLayers は失敗時に投げる（422 など）', async () => {
    mockApiFetch.mockResolvedValue(new Response('{}', { status: 422 }));
    await expect(api.getPsdLayers(12, 3)).rejects.toBeDefined();
  });
});

describe('api.describePageLoadFailure', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
  });

  it('2xx は本文を読まず（画像バイナリなので）既定文言を返す', async () => {
    mockApiFetch.mockResolvedValue(new Response('binary-data', { status: 200 }));
    await expect(api.describePageLoadFailure('/api/contents/1/page/1')).resolves.toBe(
      'ページ画像の取得に失敗しました'
    );
  });

  it('非 2xx はサーバの文言（toApiError 経由）を返す', async () => {
    mockApiFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: 'ファイルが見つかりません' }), { status: 404 })
    );
    await expect(api.describePageLoadFailure('/api/contents/1/page/1')).resolves.toBe(
      'ファイルが見つかりません'
    );
  });

  it('通信失敗（fetch 自体が reject）は既定文言を返す', async () => {
    mockApiFetch.mockRejectedValue(new Error('network down'));
    await expect(api.describePageLoadFailure('/api/contents/1/page/1')).resolves.toBe(
      'ページ画像の取得に失敗しました'
    );
  });

  it('abort（signal 由来の AbortError）は握らずに投げ直す', async () => {
    mockApiFetch.mockRejectedValue(new DOMException('aborted', 'AbortError'));
    await expect(api.describePageLoadFailure('/api/contents/1/page/1')).rejects.toMatchObject({
      name: 'AbortError'
    });
  });
});
