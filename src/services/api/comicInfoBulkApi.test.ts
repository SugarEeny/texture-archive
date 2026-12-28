import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { comicInfoBulkApi } from './comicInfoBulkApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown, status = 200): Response {
  return { ok: true, status, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}

/** 直近の呼び出しの [url, init] を取り出す */
function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('getComicInfoBulkStatus', () => {
  it('件数と例示の題名をそのまま返す', async () => {
    const status = { total: 7, pendingTotal: 4, alreadyWrittenTotal: 3, sampleTitles: ['a', 'b'] };
    mockApiFetch.mockResolvedValue(okJson(status));

    await expect(comicInfoBulkApi.getComicInfoBulkStatus()).resolves.toEqual(status);
    expect(lastCall().url).toContain('/comic-info/bulk-write');
    expect(lastCall().init?.method).toBeUndefined();
  });

  it('失敗したら status とサーバの文言つきで投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '権限がありません' }));
    await expect(comicInfoBulkApi.getComicInfoBulkStatus()).rejects.toMatchObject({
      status: 403,
      message: '権限がありません'
    });
  });
});

describe('startComicInfoBulkWrite', () => {
  it('モード・上書き・件数上限を送り、始まったタスクを返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'comic-info-bulk-write' } }, 202));

    await expect(
      comicInfoBulkApi.startComicInfoBulkWrite({
        mode: 'pending',
        overwriteForeign: false,
        limit: 10
      })
    ).resolves.toEqual({ id: 'comic-info-bulk-write' });

    const { url, init } = lastCall();
    expect(url).toContain('/comic-info/bulk-write');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      mode: 'pending',
      overwriteForeign: false,
      limit: 10
    });
  });

  // limit を省くと「全件」。undefined のキーを送らない（サーバは strict）
  it('件数上限を省くと body に limit を含めない', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'comic-info-bulk-write' } }, 202));
    await comicInfoBulkApi.startComicInfoBulkWrite({ mode: 'all', overwriteForeign: true });
    expect(JSON.parse(String(lastCall().init?.body))).toEqual({
      mode: 'all',
      overwriteForeign: true
    });
  });

  // 一括は 1 本まで。画面が理由をそのまま出せるよう文言を拾う
  it('既に走っていれば 409 をサーバの文言つきで投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '同じ処理が実行中です' }));
    await expect(
      comicInfoBulkApi.startComicInfoBulkWrite({ mode: 'pending', overwriteForeign: false })
    ).rejects.toMatchObject({ status: 409, message: '同じ処理が実行中です' });
  });
});
