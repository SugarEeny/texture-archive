import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { diffGroupsApi } from './diffGroupsApi';
import { mediaApi } from './mediaApi';
import type { DiffGroupsResponse, DiffGroupsRecomputeResponse } from '../../types/diffGroups';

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

const diffGroupsResponse: DiffGroupsResponse = {
  rootContentId: 1,
  status: 'computed',
  version: 1,
  computedAt: '2026-09-22T00:00:00.000Z',
  edited: false,
  memberContentIds: [1, 2],
  groups: [
    {
      groupNo: 0,
      pages: [
        { contentId: 1, page: 3 },
        { contentId: 2, page: 1 }
      ]
    }
  ]
};

describe('diffGroupsApi.getDiffGroupScanStatus', () => {
  it('未計算・手直し済み・全体の件数をそのまま返す', async () => {
    const status = { pending: 12, edited: 3, total: 40 };
    mockApiFetch.mockResolvedValue(okJson(status));

    await expect(diffGroupsApi.getDiffGroupScanStatus()).resolves.toEqual(status);
    expect(lastCall().url).toBe('/api/diff-groups/status');
  });

  it('権限が無ければ status 付きの ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '権限がありません' }));

    const err = await diffGroupsApi.getDiffGroupScanStatus().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 403, message: '権限がありません' });
  });
});

describe('diffGroupsApi.startDiffGroupScan', () => {
  it('入力省略時は空 body を POST する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'diff-group-scan' }, targets: 5 }, 202));
    await diffGroupsApi.startDiffGroupScan();

    const { url, init } = lastCall();
    expect(url).toBe('/api/diff-groups/backfill');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({});
  });

  it('includeEdited / limit を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'diff-group-scan' }, targets: 5 }, 202));
    await diffGroupsApi.startDiffGroupScan({ includeEdited: true, limit: 50 });

    expect(JSON.parse(String(lastCall().init?.body))).toEqual({
      includeEdited: true,
      limit: 50
    });
  });

  it('対象があれば 202 で task と targets を返す', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({ task: { id: 'diff-group-scan', status: 'running' }, targets: 5 }, 202)
    );

    await expect(diffGroupsApi.startDiffGroupScan()).resolves.toEqual({
      task: { id: 'diff-group-scan', status: 'running' },
      targets: 5
    });
  });

  // 対象 0 件は失敗ではなく 200 + task:null。「何も無かった」を例外にしない
  it('対象 0 件なら 200 で task:null・targets:0 を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: null, targets: 0 }, 200));

    await expect(diffGroupsApi.startDiffGroupScan()).resolves.toEqual({
      task: null,
      targets: 0
    });
  });

  it('既に走っていれば 409 をサーバの文言つきで投げる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '差分グループのスキャンは既に実行中です' })
    );

    await expect(diffGroupsApi.startDiffGroupScan()).rejects.toMatchObject({
      status: 409,
      message: '差分グループのスキャンは既に実行中です'
    });
  });
});

describe('mediaApi.getDiffGroups', () => {
  it(':id の家族全体の差分グループを返す', async () => {
    mockApiFetch.mockResolvedValue(okJson(diffGroupsResponse));

    await expect(mediaApi.getDiffGroups(1)).resolves.toEqual(diffGroupsResponse);
    expect(lastCall().url).toBe('/api/contents/1/diff-groups');
  });

  it('404 は status 付きの ApiError になる', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '作品が見つかりません' }));

    const err = await mediaApi.getDiffGroups(999).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, message: '作品が見つかりません' });
  });
});

describe('mediaApi.updateDiffGroups', () => {
  it('PUT で op / pages を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ ...diffGroupsResponse, edited: true }));

    const res = await mediaApi.updateDiffGroups(1, {
      op: 'merge',
      pages: [
        { contentId: 1, page: 3 },
        { contentId: 2, page: 1 }
      ]
    });

    const { url, init } = lastCall();
    expect(url).toBe('/api/contents/1/diff-groups');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({
      op: 'merge',
      pages: [
        { contentId: 1, page: 3 },
        { contentId: 2, page: 1 }
      ]
    });
    expect(res.edited).toBe(true);
  });

  it('失敗時は status 付きの ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(400, { error: 'ページが家族に属していません' }));

    await expect(
      mediaApi.updateDiffGroups(1, { op: 'remove', pages: [{ contentId: 1, page: 3 }] })
    ).rejects.toMatchObject({ status: 400, message: 'ページが家族に属していません' });
  });
});

describe('mediaApi.recomputeDiffGroups', () => {
  const recomputeResponse: DiffGroupsRecomputeResponse = {
    ...diffGroupsResponse,
    truncated: false,
    pageCount: 40,
    candidatePairs: 12,
    decodedPages: 8
  };

  it('入力省略時は空 body を POST する', async () => {
    mockApiFetch.mockResolvedValue(okJson(recomputeResponse));
    await mediaApi.recomputeDiffGroups(1);

    const { url, init } = lastCall();
    expect(url).toBe('/api/contents/1/diff-groups/recompute');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({});
  });

  it('discardEdits を送り、計算統計つきの応答を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson(recomputeResponse));

    const res = await mediaApi.recomputeDiffGroups(1, { discardEdits: true });

    expect(JSON.parse(String(lastCall().init?.body))).toEqual({ discardEdits: true });
    expect(res).toEqual(recomputeResponse);
  });

  // 手直し済みで discardEdits を明示しないと再計算で上書きしてしまうため 409 で拒む
  it('手直し済みで discardEdits 無しは 409 をサーバの文言つきで投げる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '手動修正済みです。discardEdits を指定してください' })
    );

    const err = await mediaApi.recomputeDiffGroups(1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      message: '手動修正済みです。discardEdits を指定してください'
    });
  });
});
