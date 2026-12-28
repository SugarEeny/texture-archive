import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { duplicatesApi } from './duplicatesApi';
import type { DuplicateContentBrief } from '../../types/duplicates';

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

const brief: DuplicateContentBrief = {
  id: 1,
  title: '作品',
  contentTypeId: 'manga',
  platformId: 3,
  platformName: 'DLsite',
  thumbnailUrl: '/api/media/1/thumbnail',
  createdAt: '2026-01-01T00:00:00.000Z',
  fileCount: 2,
  totalBytes: 1024,
  totalLength: 30
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('scanDuplicates', () => {
  it('limit 未指定ならクエリを付けない', async () => {
    mockApiFetch.mockResolvedValue(okJson({ pairs: [], stats: {} }));
    await duplicatesApi.scanDuplicates();
    expect(lastCall().url).toBe('/api/duplicates');
  });

  it('limit を渡したときだけ ?limit= が載る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ pairs: [], stats: {} }));
    await duplicatesApi.scanDuplicates({ limit: 20 });
    expect(lastCall().url).toBe('/api/duplicates?limit=20');
  });

  it('AbortSignal を素通しする（スキャンは重いので打ち切れる必要がある）', async () => {
    mockApiFetch.mockResolvedValue(okJson({ pairs: [], stats: {} }));
    const controller = new AbortController();
    await duplicatesApi.scanDuplicates({ signal: controller.signal });
    expect(lastCall().init?.signal).toBe(controller.signal);
  });

  it('pairs と stats をそのまま返す', async () => {
    const pair = {
      a: { ...brief, thumbnailUrl: '/api/media/1/thumbnail' },
      b: { ...brief, id: 2, thumbnailUrl: null },
      kind: 'image' as const,
      hits: 3,
      matched: 14,
      compared: 16,
      ratio: 0.875,
      verified: true,
      reason: '代表点 16 点中 14 点が一致',
      samePlatform: false
    };
    const stats = {
      scannedWorks: 10,
      fingerprintRows: 100,
      candidatePairs: 4,
      verifiedPairs: 1,
      dismissedPairs: 2,
      truncated: false,
      droppedBuckets: 0,
      droppedRows: 0,
      degenerateSkipped: 5,
      perBlock: [{ blockNo: 0, distinctKeys: 40, maxBucket: 3 }]
    };
    mockApiFetch.mockResolvedValue(okJson({ pairs: [pair], stats }));

    const res = await duplicatesApi.scanDuplicates();
    expect(res.pairs).toEqual([pair]);
    expect(res.stats).toEqual(stats);
  });
});

describe('getDuplicateDismissals', () => {
  it('dismissals キーを剥がして配列を返す', async () => {
    const row = { a: brief, b: { ...brief, id: 2 }, dismissedAt: '2026-02-02T00:00:00.000Z' };
    mockApiFetch.mockResolvedValue(okJson({ dismissals: [row] }));

    await expect(duplicatesApi.getDuplicateDismissals()).resolves.toEqual([row]);
    expect(lastCall().url).toBe('/api/duplicates/dismissals');
  });
});

describe('dismissDuplicatePair', () => {
  it('POST で JSON body を送る', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({ contentIdA: 1, contentIdB: 2, dismissedAt: '2026-02-02T00:00:00.000Z' })
    );
    const res = await duplicatesApi.dismissDuplicatePair(2, 1);

    const { url, init } = lastCall();
    expect(url).toBe('/api/duplicates/dismissals');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ contentIdA: 2, contentIdB: 1 });
    // 順序の正規化はサーバ側の責務。返ってきた順序をそのまま渡す
    expect(res).toEqual({ contentIdA: 1, contentIdB: 2, dismissedAt: '2026-02-02T00:00:00.000Z' });
  });
});

describe('undismissDuplicatePair', () => {
  it('DELETE を id 2 つのパスへ投げる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ success: true }));
    await duplicatesApi.undismissDuplicatePair(7, 9);

    const { url, init } = lastCall();
    expect(url).toBe('/api/duplicates/dismissals/7/9');
    expect(init?.method).toBe('DELETE');
  });
});

describe('エラー処理', () => {
  it('却下の取り消しが 404 なら status 404 の ApiError を投げる（文言で分岐させない）', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '却下の記録が見つかりません' }));

    const err = await duplicatesApi.undismissDuplicatePair(7, 9).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, message: '却下の記録が見つかりません' });
  });

  it('却下登録の 400 も status を保って投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(400, { error: '同じ作品は指定できません' }));

    await expect(duplicatesApi.dismissDuplicatePair(1, 1)).rejects.toMatchObject({
      status: 400,
      message: '同じ作品は指定できません'
    });
  });

  it('スキャン失敗時も status を保ち、body が読めなければ汎用文言に倒す', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json');
      }
    } as unknown as Response);

    const err = await duplicatesApi.scanDuplicates().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500, message: '重複候補の取得に失敗しました' });
  });

  it('却下一覧の 403 も status を保つ', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '権限がありません' }));

    await expect(duplicatesApi.getDuplicateDismissals()).rejects.toMatchObject({ status: 403 });
  });
});

describe('previewDuplicateFileSource', () => {
  it('POST で borrowerId / lenderId を送る', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({
        ok: true,
        freedBytes: 1,
        fileCount: 1,
        progressCount: 0,
        bookmarkCount: 0,
        annotationCount: 0
      })
    );
    await duplicatesApi.previewDuplicateFileSource({ borrowerId: 1, lenderId: 2 });

    const { url, init } = lastCall();
    expect(url).toBe('/api/duplicates/file-source/preview');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ borrowerId: 1, lenderId: 2 });
  });

  // 下見は通らない組み合わせでも 200 で返る。例外にすると理由を画面に出せない
  it('ok:false の 200 は例外にせずそのまま返す', async () => {
    const body = {
      ok: false,
      reason: 'already-linked',
      message: 'すでに実体を参照しています',
      freedBytes: 0,
      fileCount: 0,
      progressCount: 0,
      bookmarkCount: 0,
      annotationCount: 0
    };
    mockApiFetch.mockResolvedValue(okJson(body));
    await expect(
      duplicatesApi.previewDuplicateFileSource({ borrowerId: 1, lenderId: 2 })
    ).resolves.toEqual(body);
  });
});

describe('applyDuplicateFileSource', () => {
  it('進捗としおりの扱いを含めて送る（既定値をクライアントで補わない）', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({
        freedBytes: 10,
        transferredProgress: 1,
        transferredBookmarks: 2,
        removedAnnotations: 3
      })
    );
    const res = await duplicatesApi.applyDuplicateFileSource({
      borrowerId: 1,
      lenderId: 2,
      progress: 'transfer',
      bookmarks: 'discard'
    });

    const { url, init } = lastCall();
    expect(url).toBe('/api/duplicates/file-source');
    expect(JSON.parse(String(init?.body))).toEqual({
      borrowerId: 1,
      lenderId: 2,
      progress: 'transfer',
      bookmarks: 'discard'
    });
    expect(res.freedBytes).toBe(10);
  });

  // 本実行は下見と同じ検証に落ちると 409。文言マッチ無しで分岐できるよう status を保つ
  it('409 は status 付きの ApiError になる', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: 'すでに実体を参照しています' }));

    const err = await duplicatesApi
      .applyDuplicateFileSource({
        borrowerId: 1,
        lenderId: 2,
        progress: 'discard',
        bookmarks: 'discard'
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, message: 'すでに実体を参照しています' });
  });
});

describe('previewDuplicateMerge', () => {
  it('keepId / dropId を送り、差分と件数をそのまま返す', async () => {
    const body = {
      ok: true,
      diff: [{ key: 'title', label: 'タイトル', keepValue: 'A', dropValue: 'B', same: false }],
      counts: {
        tags: 1,
        creators: 0,
        bookmarks: 0,
        progress: 0,
        priceRecords: 2,
        listItems: 0,
        articles: 0,
        viewSessions: 0,
        annotations: 0,
        files: 1
      }
    };
    mockApiFetch.mockResolvedValue(okJson(body));
    const res = await duplicatesApi.previewDuplicateMerge({ keepId: 2, dropId: 1 });

    const { url, init } = lastCall();
    expect(url).toBe('/api/duplicates/merge/preview');
    expect(JSON.parse(String(init?.body))).toEqual({ keepId: 2, dropId: 1 });
    expect(res).toEqual(body);
  });
});

describe('applyDuplicateMerge', () => {
  it('項目ごとの採用を adopt として送る', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({
        movedBookmarks: 1,
        movedProgress: 2,
        movedPriceRecords: 3,
        movedViewSessions: 4,
        removedAnnotations: 5
      })
    );
    await duplicatesApi.applyDuplicateMerge({
      keepId: 2,
      dropId: 1,
      adopt: { score: 'drop', tags: 'union' }
    });

    const { url, init } = lastCall();
    expect(url).toBe('/api/duplicates/merge');
    expect(JSON.parse(String(init?.body))).toEqual({
      keepId: 2,
      dropId: 1,
      adopt: { score: 'drop', tags: 'union' }
    });
  });

  it('409 は status 付きの ApiError になる', async () => {
    mockApiFetch.mockResolvedValue(
      errJson(409, { error: '他の作品がこの作品のファイル実体を参照しています' })
    );

    await expect(
      duplicatesApi.applyDuplicateMerge({ keepId: 2, dropId: 1, adopt: {} })
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('getFingerprintStatus', () => {
  it('未計算件数と fpcalc の可用性を返す', async () => {
    const body = {
      pending: { image: 620, video: 180, audio: 12 },
      pendingTotal: 812,
      fpcalcAvailable: true
    };
    mockApiFetch.mockResolvedValue(okJson(body));

    await expect(duplicatesApi.getFingerprintStatus()).resolves.toEqual(body);
    expect(lastCall().url).toContain('/duplicates/fingerprint-status');
  });

  it('失敗したら status を保った ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(duplicatesApi.getFingerprintStatus()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('startFingerprintBackfill', () => {
  it('選んだ種別を送り、始まったタスクを返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'fingerprint-backfill' } }, 202));

    await expect(duplicatesApi.startFingerprintBackfill(['image', 'audio'])).resolves.toEqual({
      id: 'fingerprint-backfill'
    });

    const { url, init } = lastCall();
    expect(url).toContain('/duplicates/backfill');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ kinds: ['image', 'audio'] });
  });

  // 走査は 1 つまで。画面が理由をそのまま出せるよう文言を拾う
  it('既に走っていれば 409 をサーバの文言つきで投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '指紋の計算は既に実行中です' }));
    await expect(duplicatesApi.startFingerprintBackfill(['image'])).rejects.toMatchObject({
      status: 409,
      message: '指紋の計算は既に実行中です'
    });
  });
});
