import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  // ApiError も同じモジュールの export なので、丸ごと差し替えるとエラー経路で落ちる
  return { ...actual, apiFetch: vi.fn() };
});
import { apiFetch } from '../apiFetch';
import { statsApi, isStatsForbiddenError } from './statsApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, json: async () => body } as Response;
}
function okEmpty(): Response {
  return { ok: true, json: async () => ({}) } as Response;
}
function errJson(body: unknown): Response {
  return { ok: false, status: 500, json: async () => body } as Response;
}
function errStatus(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('startViewSession', () => {
  it('セッションを開始して id を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ sessionId: 42 }));

    const id = await statsApi.startViewSession({
      contentId: 7,
      fileIndex: 2,
      unitKind: 'page',
      startPos: 5
    });

    expect(id).toBe(42);
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/stats/session');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      contentId: 7,
      fileIndex: 2,
      unitKind: 'page',
      startPos: 5
    });
  });

  it('失敗時はサーバーの理由を優先して投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({ error: 'Content not found' }));
    await expect(statsApi.startViewSession({ contentId: 1, unitKind: 'page' })).rejects.toThrow(
      'Content not found'
    );
  });

  it('理由が無ければ日本語のフォールバックを投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));
    await expect(statsApi.startViewSession({ contentId: 1, unitKind: 'page' })).rejects.toThrow(
      '閲覧セッションの開始に失敗しました'
    );
  });
});

describe('beatViewSession', () => {
  it('差分を PATCH で送る', async () => {
    mockApiFetch.mockResolvedValue(okEmpty());

    await statsApi.beatViewSession(9, {
      activeMsDelta: 30_000,
      unitDeltas: [1, 2, 0, 0, 0],
      endPos: 12
    });

    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/stats/session/9');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toEqual({
      activeMsDelta: 30_000,
      unitDeltas: [1, 2, 0, 0, 0],
      endPos: 12
    });
  });

  it('離脱時は keepalive を付ける', async () => {
    // タブを閉じる瞬間の PATCH は keepalive が無いと送信前に破棄される
    mockApiFetch.mockResolvedValue(okEmpty());

    await statsApi.beatViewSession(9, { activeMsDelta: 1_000, final: true }, { keepalive: true });

    const [, init] = mockApiFetch.mock.calls[0];
    expect(init?.keepalive).toBe(true);
  });

  it('失敗しても例外を投げない（計測が閲覧を壊さない）', async () => {
    // ハートビートは付随機能。落ちてもビューアーの操作に影響させない
    mockApiFetch.mockResolvedValue(errJson({ error: 'Session not found' }));
    await expect(statsApi.beatViewSession(9, { activeMsDelta: 1 })).resolves.toBeUndefined();
  });

  it('通信自体が失敗しても例外を投げない', async () => {
    mockApiFetch.mockRejectedValue(new Error('network down'));
    await expect(statsApi.beatViewSession(9, { activeMsDelta: 1 })).resolves.toBeUndefined();
  });
});

const settings = {
  dayBoundaryHour: 4,
  tzOffsetMinutes: 540,
  readThresholdIndex: { manga: 1, cg: 1, image: 1, novel: 2 },
  idleLimitMs: {
    manga: 300_000,
    cg: 300_000,
    image: 300_000,
    novel: 600_000,
    video: 900_000,
    audio: 900_000,
    voice: 900_000
  },
  subscriptionIdleDays: 90
};

describe('getStatsSettings / putStatsSettings（サーバー全体設定）', () => {
  it('全体設定を取得する', async () => {
    mockApiFetch.mockResolvedValue(okJson(settings));

    await expect(statsApi.getStatsSettings()).resolves.toEqual(settings);
    expect(mockApiFetch.mock.calls[0][0]).toBe('/api/settings/stats');
  });

  it('取得に失敗したら日本語のフォールバックを投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));
    await expect(statsApi.getStatsSettings()).rejects.toThrow('統計設定の取得に失敗しました');
  });

  it('全体設定を丸ごと PUT する', async () => {
    mockApiFetch.mockResolvedValue(okJson(settings));

    await expect(statsApi.putStatsSettings(settings)).resolves.toEqual(settings);
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/settings/stats');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual(settings);
  });

  it('admin 以外の PUT はサーバーの拒否理由を優先して投げる', async () => {
    // PUT /settings/stats は requireAdmin。UI 側は隠すが API は 403 を返し得る
    mockApiFetch.mockResolvedValue(errJson({ error: 'Forbidden' }));
    await expect(statsApi.putStatsSettings(settings)).rejects.toThrow('Forbidden');
  });

  it('理由が無ければ日本語のフォールバックを投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));
    await expect(statsApi.putStatsSettings(settings)).rejects.toThrow(
      '統計設定の保存に失敗しました'
    );
  });
});

describe('getUserStatsSettings / putUserStatsSettings（個人設定）', () => {
  const userSettings = { recordViewSessions: true, recordTransfer: false };

  it('個人設定を取得する', async () => {
    mockApiFetch.mockResolvedValue(okJson(userSettings));

    await expect(statsApi.getUserStatsSettings()).resolves.toEqual(userSettings);
    expect(mockApiFetch.mock.calls[0][0]).toBe('/api/settings/user-stats');
  });

  it('取得に失敗したら日本語のフォールバックを投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));
    await expect(statsApi.getUserStatsSettings()).rejects.toThrow('記録設定の取得に失敗しました');
  });

  it('個人設定を丸ごと PUT する', async () => {
    mockApiFetch.mockResolvedValue(okJson(userSettings));

    await expect(statsApi.putUserStatsSettings(userSettings)).resolves.toEqual(userSettings);
    const [url, init] = mockApiFetch.mock.calls[0];
    expect(url).toBe('/api/settings/user-stats');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body as string)).toEqual(userSettings);
  });

  it('保存に失敗したら日本語のフォールバックを投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));
    await expect(statsApi.putUserStatsSettings(userSettings)).rejects.toThrow(
      '記録設定の保存に失敗しました'
    );
  });
});

function calledUrl(): string {
  return String(mockApiFetch.mock.calls[0][0]);
}

describe('統計の取得（読み取り系 7 本）', () => {
  it('それぞれ対応するパスを GET する', async () => {
    const cases: [string, () => Promise<unknown>][] = [
      ['/api/stats/activity', () => statsApi.getStatsActivity()],
      ['/api/stats/transfer', () => statsApi.getStatsTransfer()],
      ['/api/stats/library', () => statsApi.getStatsLibrary()],
      ['/api/stats/health', () => statsApi.getStatsHealth()],
      ['/api/stats/rankings', () => statsApi.getStatsRankings()],
      ['/api/stats/tags', () => statsApi.getStatsTags()],
      ['/api/stats/money', () => statsApi.getStatsMoney()]
    ];

    for (const [path, call] of cases) {
      mockApiFetch.mockReset();
      mockApiFetch.mockResolvedValue(okJson({}));
      await call();
      expect(calledUrl()).toBe(path);
    }
  });

  it('引数なしならクエリを一切付けない（サーバー既定に委ねる）', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));

    await statsApi.getStatsActivity();

    expect(calledUrl()).toBe('/api/stats/activity');
  });

  it('scope / granularity / 期間をクエリに載せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));

    await statsApi.getStatsActivity({
      scope: 'all',
      from: '2026-08-01T00:00:00.000Z',
      to: '2026-08-14T00:00:00.000Z',
      granularity: 'month'
    });

    expect(calledUrl()).toBe(
      '/api/stats/activity?scope=all&from=2026-08-01T00%3A00%3A00.000Z' +
        '&to=2026-08-14T00%3A00%3A00.000Z&granularity=month'
    );
  });

  it('from / to が undefined なら載せない（全期間はサーバー既定のキャッシュキーを使う）', async () => {
    // 空文字や 'undefined' を送ると、同じ「全期間」の要求が別キーになりキャッシュが効かない
    mockApiFetch.mockResolvedValue(okJson({}));

    await statsApi.getStatsLibrary({ scope: 'me', from: undefined, to: undefined });

    expect(calledUrl()).toBe('/api/stats/library?scope=me');
  });

  it('ランキングは metric と limit を載せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ entries: [] }));

    await statsApi.getStatsRankings({ scope: 'me', metric: 'cost-per-hour', limit: 5 });

    expect(calledUrl()).toBe('/api/stats/rankings?scope=me&metric=cost-per-hour&limit=5');
  });

  it('タグ・支出は limit を載せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ tags: [] }));
    await statsApi.getStatsTags({ limit: 10 });
    expect(calledUrl()).toBe('/api/stats/tags?limit=10');

    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue(okJson({ paidTotal: 0 }));
    await statsApi.getStatsMoney({ limit: 3 });
    expect(calledUrl()).toBe('/api/stats/money?limit=3');
  });

  it('本文をそのまま返す', async () => {
    mockApiFetch.mockResolvedValue(
      okJson({
        scope: 'me',
        granularity: 'day',
        from: '2026-08-01T00:00:00.000Z',
        to: '2026-08-14T00:00:00.000Z',
        buckets: [{ key: '2026-08-01', activeMs: 1000 }],
        streak: { current: 2, longest: 5, lastDay: '2026-08-14' },
        totals: { activeMs: 1000, viewedContents: 1 }
      })
    );

    const result = await statsApi.getStatsActivity({ scope: 'me' });

    expect(result.buckets[0].key).toBe('2026-08-01');
    expect(result.streak.longest).toBe(5);
    expect(result.totals.viewedContents).toBe(1);
  });

  it('失敗したら日本語のフォールバックを投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson({}));

    await expect(statsApi.getStatsTransfer()).rejects.toThrow('通信量の取得に失敗しました');
  });

  it('サーバーの理由があればそれを優先する', async () => {
    mockApiFetch.mockResolvedValue(
      errStatus(400, { error: 'from は to より前である必要があります' })
    );

    await expect(statsApi.getStatsActivity({ from: 'x' })).rejects.toThrow(
      'from は to より前である必要があります'
    );
  });
});

describe('403（権限不足）の区別', () => {
  it('/stats/money の 403 は StatsForbiddenError として投げる', async () => {
    // 非 admin では必ず 403。フック側が「エラー表示」ではなく「その節を出さない」を選べるよう、
    // 通常のエラーと型で区別できる必要がある
    mockApiFetch.mockResolvedValue(errStatus(403, { error: 'この操作には管理者権限が必要です' }));

    const err = await statsApi.getStatsMoney().catch((e: unknown) => e);

    expect(isStatsForbiddenError(err)).toBe(true);
    expect((err as Error).message).toBe('この操作には管理者権限が必要です');
  });

  it('金額系ランキングの 403 も同じ扱いにする（/stats/money の迂回路だから）', async () => {
    mockApiFetch.mockResolvedValue(errStatus(403, { error: '金額の統計には管理者権限が必要です' }));

    const err = await statsApi.getStatsRankings({ metric: 'price' }).catch((e: unknown) => e);

    expect(isStatsForbiddenError(err)).toBe(true);
  });

  it('403 以外は通常のエラー（隠さずに見せる）', async () => {
    mockApiFetch.mockResolvedValue(errStatus(500, { error: 'boom' }));

    const err = await statsApi.getStatsMoney().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(Error);
    expect(isStatsForbiddenError(err)).toBe(false);
  });

  it('理由が無い 403 でも日本語のフォールバックを持つ', async () => {
    mockApiFetch.mockResolvedValue(errStatus(403, {}));

    const err = await statsApi.getStatsMoney().catch((e: unknown) => e);

    expect(isStatsForbiddenError(err)).toBe(true);
    expect((err as Error).message).toBe('この統計には管理者権限が必要です');
  });
});
