import { describe, it, expect, vi, beforeEach } from 'vitest';

// モジュールを丸ごと差し替えると同ファイルの ApiError まで消えるので部分モックにする
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { inboxApi } from './inboxApi';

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
const queryOf = () => new URL(lastCall().url, 'http://localhost').searchParams;
const bodyOf = () => JSON.parse(String(lastCall().init?.body));

const emptyList = { items: [], total: 0, page: 1, pageSize: 50 };

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(okJson(emptyList));
});

describe('getCollectedList', () => {
  it('絞り込みなしならクエリを付けない', async () => {
    await inboxApi.getCollectedList();
    expect(lastCall().url).toBe('/api/inbox/collected');
  });

  it('指定した絞り込みだけをクエリに載せる', async () => {
    await inboxApi.getCollectedList({ platform: 'サイトA', broken: true, page: 2, pageSize: 20 });
    const q = queryOf();
    expect(q.get('platform')).toBe('サイトA');
    expect(q.get('broken')).toBe('true');
    expect(q.get('page')).toBe('2');
    expect(q.get('pageSize')).toBe('20');
    expect(q.has('linked')).toBe(false);
    expect(q.has('platformId')).toBe(false);
    expect(q.has('externalId')).toBe(false);
  });

  // false は「未紐付けだけ」という絞り込みそのもの。falsy を未指定扱いにすると一覧が絞れない
  it('linked: false は linked=false として送る', async () => {
    await inboxApi.getCollectedList({ linked: false });
    expect(queryOf().get('linked')).toBe('false');
  });

  it('鍵（platformId + externalId）の完全一致で引ける', async () => {
    await inboxApi.getCollectedList({ platformId: 3, externalId: 'RJ01' });
    const q = queryOf();
    expect(q.get('platformId')).toBe('3');
    expect(q.get('externalId')).toBe('RJ01');
  });

  it('空文字は未指定と同じ（絞り込みの select の「すべて」がそのまま渡せる）', async () => {
    await inboxApi.getCollectedList({ platform: '', externalId: '', q: '' });
    expect(lastCall().url).toBe('/api/inbox/collected');
  });

  it('q（題名・externalId の部分一致）と sort をクエリに載せる', async () => {
    await inboxApi.getCollectedList({ q: '魔女', sort: 'title_asc' });
    const q = queryOf();
    expect(q.get('q')).toBe('魔女');
    expect(q.get('sort')).toBe('title_asc');
  });

  it('応答をそのまま返す', async () => {
    await expect(inboxApi.getCollectedList()).resolves.toEqual(emptyList);
  });
});

describe('getCollectedTotal', () => {
  it('絞り込みに countOnly=1 を足して件数だけを返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ total: 7 }));
    await expect(
      inboxApi.getCollectedTotal({ platform: 'サイトA', linked: false, q: '魔女' })
    ).resolves.toBe(7);
    const q = queryOf();
    expect(lastCall().url).toMatch(/^\/api\/inbox\/collected\?/);
    expect(q.get('platform')).toBe('サイトA');
    expect(q.get('linked')).toBe('false');
    expect(q.get('q')).toBe('魔女');
    expect(q.get('countOnly')).toBe('1');
  });

  it('絞り込みなしでも countOnly=1 だけ付く', async () => {
    mockApiFetch.mockResolvedValue(okJson({ total: 0 }));
    await inboxApi.getCollectedTotal({});
    expect(lastCall().url).toBe('/api/inbox/collected?countOnly=1');
  });
});

describe('getCollected', () => {
  it('id 付きの URL を叩く', async () => {
    mockApiFetch.mockResolvedValue(okJson({ id: 12 }));
    await expect(inboxApi.getCollected(12)).resolves.toEqual({ id: 12 });
    expect(lastCall().url).toBe('/api/inbox/collected/12');
  });
});

describe('getCollectedResolved', () => {
  it('contentId 無しならクエリを付けない（追加ページ）', async () => {
    await inboxApi.getCollectedResolved(12);
    expect(lastCall().url).toBe('/api/inbox/collected/12/resolved');
  });

  it('contentId を渡すとクエリに載る（編集ページだけが渡す）', async () => {
    await inboxApi.getCollectedResolved(12, 5);
    expect(lastCall().url).toBe('/api/inbox/collected/12/resolved?contentId=5');
  });
});

describe('getCollectedCandidates', () => {
  it('id 付きの URL を叩き、candidates をそのまま返す', async () => {
    const candidates = [{ contentId: 5, title: '作品X', thumbnailUrl: null, score: 0.8 }];
    mockApiFetch.mockResolvedValue(okJson({ candidates }));
    await expect(inboxApi.getCollectedCandidates(12)).resolves.toEqual({ candidates });
    expect(lastCall().url).toBe('/api/inbox/collected/12/candidates');
  });
});

describe('attachCollected', () => {
  it('POST /api/inbox/attach に鍵と作品 id を送り、adoptExistingPrice は既定 false', async () => {
    await inboxApi.attachCollected({ platform: 'サイトA', externalId: 'RJ01', contentId: 9 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/attach');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual({
      platform: 'サイトA',
      externalId: 'RJ01',
      contentId: 9,
      recordPurchase: false
    });
  });

  it('recordPurchase: true をそのまま送る', async () => {
    await inboxApi.attachCollected({
      platform: 'サイトA',
      externalId: 'RJ01',
      contentId: 9,
      recordPurchase: true
    });
    expect(bodyOf().recordPurchase).toBe(true);
  });

  // 人が鍵の欄を書き換えて保存した後の attach は 409 になる。呼び出し側は status で
  // 「作品は保存済みだが紐付けていない」を出し分けるので、文言だけの Error にしない
  it('409（別の鍵が既に入っている）は status を保った ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '作品には別の鍵が入っています' }));
    await expect(
      inboxApi.attachCollected({ platform: 'サイトA', externalId: 'RJ01', contentId: 9 })
    ).rejects.toMatchObject({ status: 409, message: '作品には別の鍵が入っています' });
  });
});

describe('rememberRoleAliases', () => {
  it('POST /api/role-aliases/remember に items を送り、results を剥がして返す', async () => {
    const items = [{ platformId: 1, sourceRole: 'イラスト', creatorTypeId: 'illust' }];
    const results = [{ ...items[0], outcome: 'created' as const }];
    mockApiFetch.mockResolvedValue(okJson({ results }));

    await expect(inboxApi.rememberRoleAliases(items)).resolves.toEqual(results);
    const { url, init } = lastCall();
    expect(url).toBe('/api/role-aliases/remember');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual({ items });
  });
});

describe('rememberSitePublisher', () => {
  it('POST /api/inbox/site-publishers/remember に要求をそのまま送り、応答を返す', async () => {
    const req = { platformId: 1, publisherExternalId: 'circle-1', publisherId: 5 };
    mockApiFetch.mockResolvedValue(okJson({ outcome: 'created' }));

    await expect(inboxApi.rememberSitePublisher(req)).resolves.toEqual({ outcome: 'created' });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/site-publishers/remember');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual(req);
  });
});

describe('buildCollectedThumbnailUrl', () => {
  it('配信口の URL を組む', () => {
    expect(inboxApi.buildCollectedThumbnailUrl(7)).toBe('/api/inbox/collected/7/thumbnail');
  });
});

describe('deleteCollected', () => {
  it('DELETE /api/inbox/collected/:id を叩き、応答をそのまま返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deleted: 1 }));
    await expect(inboxApi.deleteCollected(7)).resolves.toEqual({ deleted: 1 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/collected/7');
    expect(init?.method).toBe('DELETE');
  });

  it('失敗時は既定の日本語メッセージの ApiError', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json');
      }
    } as unknown as Response);
    await expect(inboxApi.deleteCollected(7)).rejects.toMatchObject({
      message: '採録の削除に失敗しました'
    });
  });
});

describe('deleteCollectedBatch', () => {
  it('POST /api/inbox/collected/batch-delete に ids を送り、deleted をそのまま返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ deleted: 3 }));
    await expect(inboxApi.deleteCollectedBatch([1, 2, 3])).resolves.toEqual({ deleted: 3 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/collected/batch-delete');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual({ ids: [1, 2, 3] });
  });

  it('上限を超えると分割して複数回投げ、deleted を合算する', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => i + 1);
    mockApiFetch.mockResolvedValueOnce(okJson({ deleted: 500 }));
    mockApiFetch.mockResolvedValueOnce(okJson({ deleted: 1 }));

    await expect(inboxApi.deleteCollectedBatch(ids)).resolves.toEqual({ deleted: 501 });
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    const [firstCall, secondCall] = mockApiFetch.mock.calls;
    expect(JSON.parse(String(firstCall[1]?.body)).ids).toHaveLength(500);
    expect(JSON.parse(String(secondCall[1]?.body)).ids).toHaveLength(1);
  });

  it('失敗時は既定の日本語メッセージの ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(inboxApi.deleteCollectedBatch([1])).rejects.toMatchObject({
      message: '採録の一括削除に失敗しました'
    });
  });
});

describe('previewCollectedDelete', () => {
  it('POST /api/inbox/collected/batch-delete/preview に ids を送り、応答をそのまま返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ total: 3, linked: 1, purchased: 1 }));
    await expect(inboxApi.previewCollectedDelete([1, 2, 3])).resolves.toEqual({
      total: 3,
      linked: 1,
      purchased: 1
    });
    const { url, init } = lastCall();
    expect(url).toBe('/api/inbox/collected/batch-delete/preview');
    expect(init?.method).toBe('POST');
    expect(bodyOf()).toEqual({ ids: [1, 2, 3] });
  });

  it('上限を超えると分割して複数回投げ、3つの数をそれぞれ合算する', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => i + 1);
    mockApiFetch.mockResolvedValueOnce(okJson({ total: 500, linked: 100, purchased: 50 }));
    mockApiFetch.mockResolvedValueOnce(okJson({ total: 1, linked: 1, purchased: 0 }));

    await expect(inboxApi.previewCollectedDelete(ids)).resolves.toEqual({
      total: 501,
      linked: 101,
      purchased: 50
    });
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });

  it('失敗時は既定の日本語メッセージの ApiError', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, {}));
    await expect(inboxApi.previewCollectedDelete([1])).rejects.toMatchObject({
      message: '削除内容の確認に失敗しました'
    });
  });
});

describe('エラー処理', () => {
  it('サーバの日本語メッセージをそのまま ApiError に載せる', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '採録が見つかりません' }));
    await expect(inboxApi.getCollected(99)).rejects.toMatchObject({
      status: 404,
      message: '採録が見つかりません'
    });
  });

  it('エラー body が読めなければ汎用文言に倒す', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json');
      }
    } as unknown as Response);
    const err = await inboxApi.getCollectedList().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('採録一覧の取得に失敗しました');
  });
});
