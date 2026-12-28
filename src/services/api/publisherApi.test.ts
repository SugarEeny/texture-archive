import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { publisherApi } from './publisherApi';

const mockApiFetch = vi.mocked(apiFetch);

function errorJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('createPublisher', () => {
  it('409 なら status を保った ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(
      errorJson(409, { error: '同名のパブリッシャーが既に存在します' })
    );

    const err = await publisherApi.createPublisher({ name: 'すたじお' }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
    expect((err as ApiError).message).toBe('同名のパブリッシャーが既に存在します');
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errorJson(500, {}));

    await expect(publisherApi.createPublisher({ name: 'すたじお' })).rejects.toMatchObject({
      status: 500,
      message: 'パブリッシャーの作成に失敗しました'
    });
  });
});

describe('deletePublisher', () => {
  it('409 の付随情報（usageCount）を detail に載せる', async () => {
    mockApiFetch.mockResolvedValue(
      errorJson(409, { error: '使用中のため削除できません', usageCount: 2 })
    );

    await expect(publisherApi.deletePublisher(1)).rejects.toMatchObject({
      status: 409,
      detail: { usageCount: 2 }
    });
  });
});
