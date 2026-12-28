import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiFetch, ApiError } from './apiFetch';
import { getClientId } from '../utils/clientId';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.removeEventListener('auth:unauthorized', () => {});
});

describe('apiFetch', () => {
  it('credentials: include を付与して fetch を呼ぶ', async () => {
    const mockResponse = new Response('{}', { status: 200 });
    vi.mocked(fetch).mockResolvedValue(mockResponse);

    await apiFetch('/api/test');

    expect(fetch).toHaveBeenCalledWith(
      '/api/test',
      expect.objectContaining({ credentials: 'include' })
    );
  });

  it('正常レスポンスをそのまま返す', async () => {
    const mockResponse = new Response('{"ok":true}', { status: 200 });
    vi.mocked(fetch).mockResolvedValue(mockResponse);

    const res = await apiFetch('/api/test');
    expect(res.status).toBe(200);
  });

  it('init オプションをマージする', async () => {
    const mockResponse = new Response('{}', { status: 201 });
    vi.mocked(fetch).mockResolvedValue(mockResponse);

    await apiFetch('/api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });

    expect(fetch).toHaveBeenCalledWith(
      '/api/test',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Client-Id': getClientId() }
      })
    );
  });

  it('401 のとき auth:unauthorized イベントを発火する', async () => {
    const mockResponse = new Response('{"error":"認証が必要です"}', { status: 401 });
    vi.mocked(fetch).mockResolvedValue(mockResponse);

    const handler = vi.fn();
    window.addEventListener('auth:unauthorized', handler, { once: true });

    await apiFetch('/api/protected');

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('401 でもレスポンスは返す（呼び出し元が処理できる）', async () => {
    const mockResponse = new Response('{"error":"x"}', { status: 401 });
    vi.mocked(fetch).mockResolvedValue(mockResponse);

    const res = await apiFetch('/api/protected');
    expect(res.status).toBe(401);
  });

  it('200 のとき auth:unauthorized イベントを発火しない', async () => {
    const mockResponse = new Response('{}', { status: 200 });
    vi.mocked(fetch).mockResolvedValue(mockResponse);

    const handler = vi.fn();
    window.addEventListener('auth:unauthorized', handler, { once: true });

    await apiFetch('/api/test');

    expect(handler).not.toHaveBeenCalled();
    window.removeEventListener('auth:unauthorized', handler);
  });
});

describe('apiFetch の X-Client-Id', () => {
  const lastHeaders = (): HeadersInit | undefined => vi.mocked(fetch).mock.calls[0][1]?.headers;

  beforeEach(() => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 200 }));
  });

  it('書き込みメソッドには付く（plain object のまま）', async () => {
    await apiFetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(lastHeaders()).toEqual({
      'Content-Type': 'application/json',
      'X-Client-Id': getClientId()
    });
  });

  it('PUT / PATCH / DELETE にも付く', async () => {
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      vi.mocked(fetch).mockClear();
      await apiFetch('/api/x', { method });
      expect(lastHeaders()).toMatchObject({ 'X-Client-Id': getClientId() });
    }
  });

  it('GET（method 省略）/ HEAD には付けない', async () => {
    await apiFetch('/api/x', { headers: { A: 'b' } });
    expect(lastHeaders()).toEqual({ A: 'b' });
    vi.mocked(fetch).mockClear();
    await apiFetch('/api/x', { method: 'HEAD' });
    expect(lastHeaders()).toBeUndefined();
  });

  it('Headers インスタンスは複製して set し、元は変えない', async () => {
    const h = new Headers({ A: 'b' });
    await apiFetch('/api/x', { method: 'POST', headers: h });
    const sent = lastHeaders() as Headers;
    expect(sent.get('X-Client-Id')).toBe(getClientId());
    expect(sent.get('A')).toBe('b');
    expect(h.has('X-Client-Id')).toBe(false);
  });

  it('配列形式は連結する', async () => {
    await apiFetch('/api/x', { method: 'POST', headers: [['A', 'b']] });
    expect(lastHeaders()).toEqual([
      ['A', 'b'],
      ['X-Client-Id', getClientId()]
    ]);
  });
});

describe('ApiError', () => {
  it('Error のサブクラスである（既存の catch 側が壊れない後方互換の要）', () => {
    const err = new ApiError(409, '同名のクリエイターが既に存在します');

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(ApiError);
  });

  it('status と message を保持する', () => {
    const err = new ApiError(409, '同名のクリエイターが既に存在します');

    expect(err.status).toBe(409);
    expect(err.message).toBe('同名のクリエイターが既に存在します');
  });

  it('name が ApiError である', () => {
    expect(new ApiError(500, 'x').name).toBe('ApiError');
  });

  it('detail を省略すると undefined になる', () => {
    expect(new ApiError(400, 'x').detail).toBeUndefined();
  });

  it('detail に付随情報（例: 削除 409 の usageCount）を保持する', () => {
    const err = new ApiError(409, '使用中のため削除できません', { usageCount: 3 });

    expect(err.detail).toEqual({ usageCount: 3 });
  });
});
