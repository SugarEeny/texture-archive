import { describe, it, expect, vi, beforeEach } from 'vitest';

// ApiError は実体を残す（toApiError が `new ApiError(...)` するため。丸ごと差し替えると
// 非 2xx 系のテストが「export が mock に無い」で偽陽性になる）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { subscriptionPlanApi } from './subscriptionPlanApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(okJson([]));
});

describe('getSubscriptionPlans', () => {
  it('引数なしならクエリを付けない', async () => {
    await subscriptionPlanApi.getSubscriptionPlans();

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-plans');
  });

  // 旧シグネチャ（authorName 文字列）の呼び出し元がまだ居るため落とさない
  it('文字列を渡すと authorName クエリとして送る（旧シグネチャ互換）', async () => {
    await subscriptionPlanApi.getSubscriptionPlans('作者A');

    expect(mockApiFetch).toHaveBeenCalledWith(
      `/api/subscription-plans?authorName=${encodeURIComponent('作者A')}`
    );
  });

  it('{ authorId } を渡すと authorId クエリとして送る', async () => {
    await subscriptionPlanApi.getSubscriptionPlans({ authorId: 42 });

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-plans?authorId=42');
  });

  // サーバ側の優先順位（authorId > authorName）と揃える。両方送ると
  // どちらが効いたのかリクエストログから読めなくなる
  it('authorId と authorName を両方渡すと authorId だけを送る', async () => {
    await subscriptionPlanApi.getSubscriptionPlans({ authorId: 42, authorName: '作者A' });

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-plans?authorId=42');
  });
  it('includeArchived を渡すとクエリに載せる（判定と候補の母集団を揃えるため）', async () => {
    await subscriptionPlanApi.getSubscriptionPlans({ authorId: 42, includeArchived: true });

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/api/subscription-plans?authorId=42&includeArchived=true'
    );
  });

  it('includeArchived が false ならクエリに出さない（既定は有効プランのみ）', async () => {
    await subscriptionPlanApi.getSubscriptionPlans({ authorId: 42, includeArchived: false });

    expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-plans?authorId=42');
  });
});

describe('createSubscriptionPlan', () => {
  /** POST の body（JSON 文字列）を取り出す */
  function postedBody(): Record<string, unknown> {
    const [, init] = mockApiFetch.mock.calls[0] as [string, RequestInit];
    return JSON.parse(String(init.body)) as Record<string, unknown>;
  }

  it('authorId を渡したら body に載せる（マスタ画面の「プランを追加」はこちらを使う）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ id: 1 }));

    await subscriptionPlanApi.createSubscriptionPlan({ name: 'プレミアム', tier: 1, authorId: 42 });

    expect(postedBody()).toEqual({ name: 'プレミアム', tier: 1, authorId: 42 });
  });

  it('authorName だけでも作れる（作者がまだ id 未確定の追加フォーム向け）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ id: 1 }));

    await subscriptionPlanApi.createSubscriptionPlan({
      name: 'プレミアム',
      tier: 1,
      authorName: '作者A'
    });

    expect(postedBody()).toEqual({ name: 'プレミアム', tier: 1, authorName: '作者A' });
  });

  it('authorId と authorName の両方を渡したら両方載せる（サーバは authorId を優先する）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ id: 1 }));

    await subscriptionPlanApi.createSubscriptionPlan({
      name: 'プレミアム',
      tier: 1,
      authorId: 42,
      authorName: '作者A'
    });

    expect(postedBody()).toEqual({
      name: 'プレミアム',
      tier: 1,
      authorId: 42,
      authorName: '作者A'
    });
  });
});

describe('バナー画像', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'banner.webp', { type: 'image/webp' });

  function errorJson(status: number, body: unknown): Response {
    return { ok: false, status, json: async () => body } as Response;
  }

  describe('uploadSubscriptionPlanBanner', () => {
    it('POST /:id/banner へ File をそのまま本文にし、Content-Type は file.type にする', async () => {
      mockApiFetch.mockResolvedValue(okJson({ id: 7 }));

      await subscriptionPlanApi.uploadSubscriptionPlanBanner(7, file);

      expect(mockApiFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockApiFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('/api/subscription-plans/7/banner');
      expect(init.method).toBe('POST');
      expect(init.body).toBe(file);
      expect(init.headers).toEqual({ 'Content-Type': 'image/webp' });
    });

    it('失敗時はサーバの文言と status を持つ ApiError を投げる', async () => {
      mockApiFetch.mockResolvedValue(errorJson(400, { error: 'SVG は受け付けられません' }));

      const err = await subscriptionPlanApi
        .uploadSubscriptionPlanBanner(7, file)
        .catch((e: unknown) => e);

      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(400);
      expect((err as ApiError).message).toBe('SVG は受け付けられません');
    });

    it('サーバが文言を返さない（本文が JSON でない）ときは既定の文言を使う', async () => {
      mockApiFetch.mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        }
      } as unknown as Response);

      await expect(subscriptionPlanApi.uploadSubscriptionPlanBanner(7, file)).rejects.toMatchObject(
        {
          status: 502,
          message: 'バナー画像のアップロードに失敗しました'
        }
      );
    });
  });

  describe('deleteSubscriptionPlanBanner', () => {
    it('DELETE /:id/banner を呼ぶ', async () => {
      mockApiFetch.mockResolvedValue(okJson({ id: 7 }));

      await subscriptionPlanApi.deleteSubscriptionPlanBanner(7);

      expect(mockApiFetch).toHaveBeenCalledWith('/api/subscription-plans/7/banner', {
        method: 'DELETE'
      });
    });

    it('失敗時はサーバの文言と status を持つ ApiError を投げる', async () => {
      mockApiFetch.mockResolvedValue(errorJson(404, { error: 'プランが見つかりません' }));

      await expect(subscriptionPlanApi.deleteSubscriptionPlanBanner(7)).rejects.toMatchObject({
        name: 'ApiError',
        status: 404,
        message: 'プランが見つかりません'
      });
    });
  });
});
