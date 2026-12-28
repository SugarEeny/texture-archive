import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { inboxFilesApi } from './inboxFilesApi';
import type {
  CollectedFilesDetail,
  CollectedFilesStageResult
} from '../../../server/helpers/inbox/collectedDtoTypes';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown, status = 200): Response {
  return { ok: true, status, json: () => Promise.resolve(body) } as Response;
}
function noContent(status = 204): Response {
  return { ok: true, status } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: () => Promise.resolve(body) } as Response;
}

/** 直近の呼び出しの [url, init] を取り出す */
function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('inboxFilesApi.getCollectedFiles', () => {
  it('GET で束の詳細を返す', async () => {
    const detail: CollectedFilesDetail = { groups: [] };
    mockApiFetch.mockResolvedValue(okJson(detail));

    await expect(inboxFilesApi.getCollectedFiles(12)).resolves.toEqual(detail);
    expect(lastCall().url).toBe('/api/inbox/collected/12/files');
  });

  it('採録が無ければ status 付きの ApiError になる', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '採録が見つかりません' }));

    const err = await inboxFilesApi.getCollectedFiles(999).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, message: '採録が見つかりません' });
  });
});

describe('inboxFilesApi.buildCollectedFileUrl', () => {
  it('collectedRoutes の collectedFileUrl と同じ URL を作る（fetch は行わない）', () => {
    expect(inboxFilesApi.buildCollectedFileUrl(12, 3)).toBe('/api/inbox/collected/12/files/3');
    expect(inboxFilesApi.buildCollectedFileUrl(12, 0, 'text')).toBe(
      '/api/inbox/collected/12/files/0?kind=text'
    );
    expect(mockApiFetch).not.toHaveBeenCalled();
  });
});

describe('inboxFilesApi.deleteCollectedFiles', () => {
  it('DELETE で setId をクエリに付ける', async () => {
    mockApiFetch.mockResolvedValue(noContent());

    await inboxFilesApi.deleteCollectedFiles(12, 5);

    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/collected/12/files?setId=5');
    expect(init?.method).toBe('DELETE');
  });

  // キューが「束が入れ替わった」を判別できるよう、409 はメッセージだけでなく status も保つ
  it('束が入れ替わっていれば 409 を status 付きの ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '指定した作品ファイルは既に入れ替わっています' })
    );

    const err = await inboxFilesApi.deleteCollectedFiles(12, 5).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      message: '指定した作品ファイルは既に入れ替わっています'
    });
  });

  it('完了済みの束が無ければ 404 の ApiError になる', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '完了済みの作品ファイルがありません' }));

    const err = await inboxFilesApi.deleteCollectedFiles(12, 5).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, message: '完了済みの作品ファイルがありません' });
  });
});

describe('inboxFilesApi.discardCollectedPendingFiles', () => {
  it('DELETE で受信途中の作品ファイルを破棄する', async () => {
    mockApiFetch.mockResolvedValue(noContent());

    await inboxFilesApi.discardCollectedPendingFiles(12);

    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/collected/12/pending-files');
    expect(init?.method).toBe('DELETE');
  });

  it('kind を付けるとその種類の受信途中だけを破棄する', async () => {
    mockApiFetch.mockResolvedValue(noContent());

    await inboxFilesApi.discardCollectedPendingFiles(12, 'audio');

    expect(lastCall().url).toBe('/api/inbox/collected/12/pending-files?kind=audio');
  });

  it('失敗時は status 付きの ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));

    const err = await inboxFilesApi.discardCollectedPendingFiles(12).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500 });
  });
});

describe('inboxFilesApi.stageCollectedFiles', () => {
  it('POST で setId / contentId / slotIndex を送る', async () => {
    const result: CollectedFilesStageResult = { staged: 3, alreadyImported: false };
    mockApiFetch.mockResolvedValue(okJson(result));

    await expect(
      inboxFilesApi.stageCollectedFiles(12, { setId: 5, contentId: 9, slotIndex: 0 })
    ).resolves.toEqual(result);

    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/collected/12/files/stage');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ setId: 5, contentId: 9, slotIndex: 0 });
  });

  it('リロード後の再開で既に取り込み済みなら 200 で alreadyImported:true を返す', async () => {
    const result: CollectedFilesStageResult = { staged: 0, alreadyImported: true };
    mockApiFetch.mockResolvedValue(okJson(result));

    await expect(
      inboxFilesApi.stageCollectedFiles(12, { setId: 5, contentId: 9, slotIndex: 0 })
    ).resolves.toEqual(result);
  });

  it('別の作品へ既に取り込み済みなら 409 を status 付きの ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '既に別の作品へ取り込み済みです' }));

    const err = await inboxFilesApi
      .stageCollectedFiles(12, { setId: 5, contentId: 9, slotIndex: 0 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, message: '既に別の作品へ取り込み済みです' });
  });
});
