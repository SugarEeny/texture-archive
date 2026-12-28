import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { creatorApi } from './creatorApi';

const mockApiFetch = vi.mocked(apiFetch);

function errorJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('createCreator', () => {
  it('409 なら status を保った ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(
      errorJson(409, { error: '同名・同識別テキストのクリエイターが既に存在します' })
    );

    // 文言ではなく status で重複を見分けられることが要点
    await expect(creatorApi.createCreator({ name: 'ろすと' })).rejects.toMatchObject({
      status: 409,
      message: '同名・同識別テキストのクリエイターが既に存在します'
    });
  });

  it('投げるのは Error のサブクラス（既存の catch 側が壊れない）', async () => {
    mockApiFetch.mockResolvedValue(errorJson(409, { error: '既に存在します' }));

    const err = await creatorApi.createCreator({ name: 'ろすと' }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toBeInstanceOf(Error);
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errorJson(500, {}));

    await expect(creatorApi.createCreator({ name: 'ろすと' })).rejects.toMatchObject({
      status: 500,
      message: 'クリエイターの作成に失敗しました'
    });
  });
});

describe('deleteCreator', () => {
  it('409 の付随情報（usageCount）を detail に載せる', async () => {
    mockApiFetch.mockResolvedValue(
      errorJson(409, { error: '使用中のため削除できません', usageCount: 3 })
    );

    await expect(creatorApi.deleteCreator(1)).rejects.toMatchObject({
      status: 409,
      message: '使用中のため削除できません',
      detail: { usageCount: 3 }
    });
  });
});

describe('uploadCreatorCover', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'cover.webp', { type: 'image/webp' });

  it('POST /:id/cover へ File をそのまま本文にし、Content-Type は file.type にする', async () => {
    mockApiFetch.mockResolvedValue({ ok: true, status: 200 } as Response);

    await creatorApi.uploadCreatorCover(7, file);

    const [url, init] = mockApiFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/creators/7/cover');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(file);
    expect(init.headers).toEqual({ 'Content-Type': 'image/webp' });
  });

  it('失敗時はサーバの文言と status を持つ ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errorJson(400, { error: 'SVG は受け付けられません' }));

    const err = await creatorApi.uploadCreatorCover(7, file).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, message: 'SVG は受け付けられません' });
  });

  it('本文が JSON でないときは既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      }
    } as unknown as Response);

    await expect(creatorApi.uploadCreatorCover(7, file)).rejects.toMatchObject({
      status: 502,
      message: 'カバー画像のアップロードに失敗しました'
    });
  });
});

describe('deleteCreatorCover', () => {
  it('DELETE /:id/cover を呼ぶ', async () => {
    mockApiFetch.mockResolvedValue({ ok: true, status: 200 } as Response);

    await creatorApi.deleteCreatorCover(7);

    expect(mockApiFetch).toHaveBeenCalledWith('/api/creators/7/cover', { method: 'DELETE' });
  });

  it('失敗時はサーバの文言と status を持つ ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errorJson(404, { error: 'クリエイターが見つかりません' }));

    await expect(creatorApi.deleteCreatorCover(7)).rejects.toMatchObject({
      status: 404,
      message: 'クリエイターが見つかりません'
    });
  });
});
