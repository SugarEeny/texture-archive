import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSetupStatus, completeSetup } from './auth';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getSetupStatus', () => {
  it('GET /api/setup/status の needsSetup を返す', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{"needsSetup":true}', { status: 200 }));

    await expect(getSetupStatus()).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      '/api/setup/status',
      expect.objectContaining({ credentials: 'include' })
    );
  });

  it('needsSetup が false ならそのまま false を返す', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{"needsSetup":false}', { status: 200 }));

    await expect(getSetupStatus()).resolves.toBe(false);
  });

  // セットアップ済みの通常運用でここが落ちてもログイン画面は出したいので throw しない
  it('サーバーがエラーを返しても throw せず false を返す', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 500 }));

    await expect(getSetupStatus()).resolves.toBe(false);
  });

  it('通信自体が失敗しても throw せず false を返す', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network error'));

    await expect(getSetupStatus()).resolves.toBe(false);
  });
});

describe('completeSetup', () => {
  const input = { token: 'tok', username: 'admin', password: 'password123' };

  it('POST /api/setup に入力を送り作成されたユーザーを返す', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('{"user":{"id":"u1","username":"admin","role":"admin"}}', { status: 201 })
    );

    await expect(completeSetup(input)).resolves.toEqual({
      id: 'u1',
      username: 'admin',
      role: 'admin'
    });
    expect(fetch).toHaveBeenCalledWith(
      '/api/setup',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        // Content-Type が無いと fetch は text/plain を付け、express.json() が本文を
        // パースせず「セットアップトークンは必須です」で永久にセットアップできなくなる
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      })
    );
  });

  it('サーバーのエラーメッセージをそのまま throw する', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('{"error":"セットアップトークンが正しくありません"}', { status: 403 })
    );

    await expect(completeSetup(input)).rejects.toThrow('セットアップトークンが正しくありません');
  });

  it('429 は再試行を促す固定メッセージにする', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{"error":"too many"}', { status: 429 }));

    await expect(completeSetup(input)).rejects.toThrow(
      '試行回数が多すぎます。しばらく後にお試しください。'
    );
  });

  it('error が無いレスポンスには既定メッセージを使う', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 400 }));

    await expect(completeSetup(input)).rejects.toThrow('セットアップに失敗しました');
  });
});
