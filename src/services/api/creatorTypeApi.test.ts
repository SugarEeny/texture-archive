import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { creatorTypeApi } from './creatorTypeApi';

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

const row = { id: 'illust', name: 'イラスト', builtin: true, usageCount: 3, aliasCount: 1 };

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(okJson(row));
});

describe('getCreatorTypes', () => {
  // 役割一覧の GET はこの口だけ（/master-data は builtin も件数も持たない）
  it('件数付きの一覧を叩く', async () => {
    mockApiFetch.mockResolvedValue(okJson([row]));
    await expect(creatorTypeApi.getCreatorTypes()).resolves.toEqual([row]);
    expect(lastCall().url).toBe('/api/creator-types');
  });
});

describe('createCreatorType', () => {
  // 応答は一覧と同じ件数込みの 1 形（作成直後は 0 / 0）。画面が一覧へそのまま足せる
  it('POST で id と名前を送り、件数込みの行が返る', async () => {
    const created = { id: 'colorist', name: '彩色', builtin: false, usageCount: 0, aliasCount: 0 };
    mockApiFetch.mockResolvedValue(okJson(created, 201));
    await expect(
      creatorTypeApi.createCreatorType({ id: 'colorist', name: '彩色' })
    ).resolves.toEqual(created);
    const { url, init } = lastCall();
    expect(url).toBe('/api/creator-types');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual({ id: 'colorist', name: '彩色' });
  });

  it('id か名前の重複 409 は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '同じ id の役割が既にあります' }));
    await expect(
      creatorTypeApi.createCreatorType({ id: 'illust', name: 'x' })
    ).rejects.toMatchObject({ status: 409, message: '同じ id の役割が既にあります' });
  });
});

describe('updateCreatorType', () => {
  // id は作成後変更不可（body に id を含めるとサーバは 400）。パスにだけ載せる
  it('PUT /creator-types/:id に名前だけを送り、件数込みの行が返る', async () => {
    const renamed = { ...row, name: '作画' };
    mockApiFetch.mockResolvedValue(okJson(renamed));
    await expect(creatorTypeApi.updateCreatorType('illust', { name: '作画' })).resolves.toEqual(
      renamed
    );
    const { url, init } = lastCall();
    expect(url).toBe('/api/creator-types/illust');
    expect(init?.method).toBe('PUT');
    expect(bodyOf()).toEqual({ name: '作画' });
  });
});

describe('deleteCreatorType', () => {
  it('DELETE を投げる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ success: true }));
    await creatorTypeApi.deleteCreatorType('colorist');
    const { url, init } = lastCall();
    expect(url).toBe('/api/creator-types/colorist');
    expect(init?.method).toBe('DELETE');
  });

  // 画面は「起動時投入なので消せない」と「使用中なので消せない」を出し分ける
  it('起動時投入の 409 は detail に builtin を載せる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '起動時に投入される役割は削除できません', builtin: true })
    );
    await expect(creatorTypeApi.deleteCreatorType('author')).rejects.toMatchObject({
      status: 409,
      message: '起動時に投入される役割は削除できません',
      detail: { builtin: true }
    });
  });

  it('使用中の 409 は detail に usageCount / aliasCount を載せる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '使用中のため削除できません', usageCount: 2, aliasCount: 1 })
    );
    await expect(creatorTypeApi.deleteCreatorType('colorist')).rejects.toMatchObject({
      status: 409,
      detail: { usageCount: 2, aliasCount: 1 }
    });
  });

  it('サーバーが error を返さなければ既定の文言を使う', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    const err = await creatorTypeApi.deleteCreatorType('colorist').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('役割の削除に失敗しました');
  });
});
