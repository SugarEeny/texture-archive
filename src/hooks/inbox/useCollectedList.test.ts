import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { getCollectedList: vi.fn(), getCollected: vi.fn(), getCollectedTotal: vi.fn() }
}));

import { api } from '../../services/api';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../../utils/serverEventsStore';
import type { CollectedFileSetGroup } from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedItem, CollectedListParams } from '../../services/api/inboxApi';
import {
  ACTIVE_ROW_REFRESH_MS,
  COLLECTED_PAGE_SIZE,
  EMPTY_COLLECTED_FILTERS,
  useCollectedList
} from './useCollectedList';

const mockList = vi.mocked(api.getCollectedList);
const mockGetOne = vi.mocked(api.getCollected);
const mockTotal = vi.mocked(api.getCollectedTotal);

/** jsdom の visibilityState は読み取り専用なので defineProperty で差し替えてイベントを撃つ */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}
/** 直近の呼び出しのクエリ（フックは必ず引数付きで呼ぶので undefined は来ない） */
const lastQuery = (): CollectedListParams =>
  mockList.mock.calls[mockList.mock.calls.length - 1][0] ?? {};

function item(
  id: number,
  title: string,
  fileSets: Pick<CollectedFileSetGroup, 'complete' | 'pending'> = { complete: null, pending: null }
): CollectedItem {
  return {
    id,
    platformId: 3,
    platform: 'サイトA',
    platformProvisional: false,
    externalId: `RJ0${id}`,
    url: 'https://example.test',
    payload: { title, creators: [], tagNames: [] },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: false,
    thumbnailUrl: null,
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T00:00:00.000Z',
    receivedAt: '2026-09-01T00:00:00.000Z',
    purchased: false,
    fileSetGroups: fileSets.complete || fileSets.pending ? [groupOf(fileSets)] : []
  };
}

function groupOf(
  fileSets: Pick<CollectedFileSetGroup, 'complete' | 'pending'>
): CollectedFileSetGroup {
  const kind = fileSets.complete?.kind ?? fileSets.pending?.kind ?? 'images';
  return { kind, ...fileSets };
}

/** 受信途中の束を持つ item。既定は通信中（active）。受信待ち・放置は引数で */
function activeItem(
  id: number,
  title: string,
  state: { active: boolean; stale: boolean } = { active: true, stale: false }
): CollectedItem {
  return item(id, title, {
    complete: null,
    pending: {
      setId: id * 10,
      kind: 'images',
      fileCount: 40,
      totalBytes: 1000,
      createdAt: '2026-09-01T00:00:00.000Z',
      ...state
    }
  });
}

const COUNTS = { all: 0, unlinked: 0, linked: 0, broken: 0 };

beforeEach(() => {
  mockList.mockReset();
  mockGetOne.mockReset();
  mockTotal.mockReset();
  mockList.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: COLLECTED_PAGE_SIZE,
    counts: COUNTS
  });
  setVisibility('visible');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useCollectedList probeTotal', () => {
  it('今の絞り込み（ページ指定なし）で件数だけ問い合わせて total を返す', async () => {
    mockTotal.mockResolvedValue(9);
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() =>
      result.current.setFilters({ ...EMPTY_COLLECTED_FILTERS, platform: 'サイトA', q: '魔女' })
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await expect(result.current.probeTotal()).resolves.toBe(9);
    expect(mockTotal).toHaveBeenCalledWith({ platform: 'サイトA', linked: false, q: '魔女' });
  });
});

describe('useCollectedList', () => {
  it('初回は 1 ページ目をサーバ上限（100件）で取り、既定の絞り込み（未紐付け）を載せる', async () => {
    const { result } = renderHook(() => useCollectedList());
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(lastQuery()).toEqual({ linked: false, page: 1, pageSize: 100 });
    expect(result.current.filters).toEqual(EMPTY_COLLECTED_FILTERS);
  });

  it('loadMore で継ぎ足し、読み切ると hasMore が消える', async () => {
    mockList.mockResolvedValueOnce({
      items: [item(1, '魔女の旅')],
      total: 2,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasMore).toBe(true);

    mockList.mockResolvedValueOnce({
      items: [item(2, '海の家')],
      total: 2,
      page: 2,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    act(() => result.current.loadMore());

    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.items.map((i) => i.id)).toEqual([1, 2]);
    expect(result.current.hasMore).toBe(false);
    expect(lastQuery().page).toBe(2);
  });

  it('絞り込みを変えると 1 ページ目からやり直す', async () => {
    mockList.mockResolvedValueOnce({
      items: [item(1, '魔女の旅')],
      total: 5,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    mockList.mockResolvedValueOnce({
      items: [item(2, '海の家')],
      total: 5,
      page: 2,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => result.current.setFilters({ ...EMPTY_COLLECTED_FILTERS, platform: 'サイトA' }));

    await waitFor(() =>
      expect(lastQuery()).toEqual({ platform: 'サイトA', linked: false, page: 1, pageSize: 100 })
    );
    expect(result.current.items).toEqual([]);
  });

  it('q と sort がクエリに写る', async () => {
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() =>
      result.current.setFilters({
        ...EMPTY_COLLECTED_FILTERS,
        q: '魔女',
        sort: 'title_asc'
      })
    );

    await waitFor(() =>
      expect(lastQuery()).toEqual({
        linked: false,
        q: '魔女',
        sort: 'title_asc',
        page: 1,
        pageSize: 100
      })
    );
  });

  it('status が linked / broken / all でクエリが変わる', async () => {
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.setFilters({ ...EMPTY_COLLECTED_FILTERS, status: 'linked' }));
    await waitFor(() => expect(lastQuery()).toEqual({ linked: true, page: 1, pageSize: 100 }));

    act(() => result.current.setFilters({ ...EMPTY_COLLECTED_FILTERS, status: 'broken' }));
    await waitFor(() => expect(lastQuery()).toEqual({ broken: true, page: 1, pageSize: 100 }));

    act(() => result.current.setFilters({ ...EMPTY_COLLECTED_FILTERS, status: 'all' }));
    await waitFor(() => expect(lastQuery()).toEqual({ page: 1, pageSize: 100 }));
  });

  it('counts と total を返す', async () => {
    mockList.mockResolvedValueOnce({
      items: [],
      total: 42,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: { all: 42, unlinked: 10, linked: 30, broken: 2 }
    });
    const { result } = renderHook(() => useCollectedList());

    await waitFor(() => expect(result.current.total).toBe(42));
    expect(result.current.counts).toEqual({ all: 42, unlinked: 10, linked: 30, broken: 2 });
  });

  it('replaceItem は 1 行だけ差し替える', async () => {
    mockList.mockResolvedValueOnce({
      items: [item(1, '魔女の旅'), item(2, '海の家')],
      total: 2,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => result.current.replaceItem({ ...item(1, '魔女の旅（改）') }));

    expect(result.current.items[0].payload.title).toBe('魔女の旅（改）');
    expect(result.current.items[1].payload.title).toBe('海の家');
  });

  it('removeItems は items・total・counts を減らす', async () => {
    mockList.mockResolvedValueOnce({
      items: [item(1, '魔女の旅'), item(2, '海の家')],
      total: 2,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: { all: 2, unlinked: 2, linked: 0, broken: 0 }
    });
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => result.current.removeItems([item(1, '魔女の旅')]));

    expect(result.current.items.map((i) => i.id)).toEqual([2]);
    expect(result.current.total).toBe(1);
    expect(result.current.counts).toEqual({ all: 1, unlinked: 1, linked: 0, broken: 0 });
  });

  it('removeItems は存在しない id を渡しても壊れない', async () => {
    mockList.mockResolvedValueOnce({
      items: [item(1, '魔女の旅')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
    });
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    act(() => result.current.removeItems([item(999, '存在しない')]));

    expect(result.current.items.map((i) => i.id)).toEqual([1]);
    expect(result.current.total).toBe(1);
    expect(result.current.counts).toEqual({ all: 1, unlinked: 1, linked: 0, broken: 0 });
  });

  it('絞り込みを変えた後は removeItems が古い一覧に効かない', async () => {
    mockList.mockResolvedValueOnce({
      items: [item(1, '魔女の旅')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
    });
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    const staleItem = result.current.items[0];

    mockList.mockResolvedValueOnce({
      items: [item(2, '海の家')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
    });
    act(() => result.current.setFilters({ ...EMPTY_COLLECTED_FILTERS, platform: 'サイトA' }));
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual([2]));

    act(() => result.current.removeItems([staleItem]));

    expect(result.current.items.map((i) => i.id)).toEqual([2]);
    expect(result.current.total).toBe(1);
  });

  it('取得に失敗したら error を持つ', async () => {
    mockList.mockRejectedValue(new Error('403'));
    const { result } = renderHook(() => useCollectedList());

    await waitFor(() => expect(result.current.error).toBe('403'));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.items).toEqual([]);
  });
});

describe('useCollectedList: reloadInPlace', () => {
  const page = (items: CollectedItem[], total: number, p = 1) => ({
    items,
    total,
    page: p,
    pageSize: COLLECTED_PAGE_SIZE,
    counts: COUNTS
  });

  it('取り直し中も items を保ち isLoading を立てず、結果で差し替える', async () => {
    mockList.mockResolvedValueOnce(page([item(1, '魔女の旅')], 1));
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    let resolve: (v: ReturnType<typeof page>) => void = () => {};
    mockList.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.reloadInPlace();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.items.map((i) => i.id)).toEqual([1]);

    await act(async () => {
      resolve(page([item(9, '新着'), item(1, '魔女の旅')], 2));
      await done;
    });
    expect(result.current.items.map((i) => i.id)).toEqual([9, 1]);
    expect(result.current.total).toBe(2);
  });

  it('2 ページ読んだ後は 2 ページとも取り直して連結する', async () => {
    mockList.mockResolvedValueOnce(page([item(1, 'a')], 2));
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    mockList.mockResolvedValueOnce(page([item(2, 'b')], 2, 2));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    mockList.mockClear();
    mockList.mockResolvedValueOnce(page([item(1, 'a2')], 2));
    mockList.mockResolvedValueOnce(page([item(2, 'b2')], 2, 2));
    await act(async () => {
      await result.current.reloadInPlace();
    });
    expect(mockList.mock.calls.map((c) => c[0]?.page)).toEqual([1, 2]);
    expect(result.current.items.map((i) => i.payload.title)).toEqual(['a2', 'b2']);
  });

  it('失敗したら reject し、前の items を保つ', async () => {
    mockList.mockResolvedValueOnce(page([item(1, 'a')], 1));
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    mockList.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      await expect(result.current.reloadInPlace()).rejects.toThrow('boom');
    });
    expect(result.current.items.map((i) => i.id)).toEqual([1]);
    expect(result.current.error).toBeNull();
  });

  it('取り直しより前に始まった loadMore の結果は継ぎ足さない', async () => {
    mockList.mockResolvedValueOnce(page([item(1, 'a')], 2));
    const { result } = renderHook(() => useCollectedList());
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    let resolveMore: (v: ReturnType<typeof page>) => void = () => {};
    mockList.mockReturnValueOnce(new Promise((r) => (resolveMore = r)));
    act(() => result.current.loadMore());

    mockList.mockResolvedValueOnce(page([item(1, 'a2')], 2));
    await act(async () => {
      await result.current.reloadInPlace();
    });
    await act(async () => {
      resolveMore(page([item(2, 'b')], 2, 2));
    });
    expect(result.current.items.map((i) => i.id)).toEqual([1]);
  });
});

describe('useCollectedList: 「受信中(active)」行の再取得', () => {
  // 偽タイマー下では RTL の waitFor がタイマーを進めないため、
  // 初回取得の解決は advanceTimersByTimeAsync(0)（= マイクロタスクの flush）で待つ（useWidgetContents.test.ts と同じ作法）
  const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

  it('active な行があれば間隔ごとに個別再取得し、replaceItem で差し替える（一覧全体は取り直さない）', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [activeItem(1, '受信中の作品')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    const { result } = renderHook(() => useCollectedList());
    await flush();
    expect(result.current.items).toHaveLength(1);

    mockGetOne.mockResolvedValueOnce(item(1, '受信中の作品（改）'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS);
    });

    // 一覧の再取得（getCollectedList）ではなく、その行だけの再取得
    expect(mockGetOne).toHaveBeenCalledWith(1);
    expect(mockList).toHaveBeenCalledTimes(1);
    expect(result.current.items[0].payload.title).toBe('受信中の作品（改）');
  });

  it('active な行が無ければ何度間隔が経っても再取得しない', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [item(1, '完了済み')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    renderHook(() => useCollectedList());
    await flush();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS * 3);
    });
    expect(mockGetOne).not.toHaveBeenCalled();
  });

  // 受信待ちの行に拡張が送り始めたら、行もスピナーへ変わってほしい（ユーザー要望）。
  // 放置（24 時間超）の行は送り直される見込みが薄いので対象にしない
  it('受信待ち（通信なし）の行も取り直し、放置の行は取り直さない', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [
        activeItem(1, '受信待ちの作品', { active: false, stale: false }),
        activeItem(2, '放置の作品', { active: false, stale: true })
      ],
      total: 2,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    mockGetOne.mockResolvedValue(activeItem(1, '受信待ちの作品'));
    renderHook(() => useCollectedList());
    await flush();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS);
    });
    expect(mockGetOne).toHaveBeenCalledWith(1);
    expect(mockGetOne).not.toHaveBeenCalledWith(2);
  });

  // 受信途中は 2 種類目以降の群にもある（古い fileSets は代表の 1 群だけ）
  it('どれかの群に受信途中があれば取り直す（代表の群が完了でも）', async () => {
    vi.useFakeTimers();
    const base = item(1, '複数種類の作品');
    const multi: CollectedItem = {
      ...base,
      fileSetGroups: [
        {
          kind: 'images',
          complete: {
            setId: 1,
            kind: 'images',
            fileCount: 3,
            totalBytes: 10,
            completedAt: '2026-09-01T00:00:00.000Z',
            imported: null
          },
          pending: null
        },
        {
          kind: 'audio',
          complete: null,
          pending: {
            setId: 2,
            kind: 'audio',
            fileCount: 2,
            totalBytes: 10,
            createdAt: '2026-09-01T00:00:00.000Z',
            active: true,
            stale: false
          }
        }
      ]
    };
    mockList.mockResolvedValueOnce({
      items: [multi],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    mockGetOne.mockResolvedValue(item(1, '複数種類の作品'));
    renderHook(() => useCollectedList());
    await flush();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS);
    });
    expect(mockGetOne).toHaveBeenCalledWith(1);
  });

  it('再取得の結果 active で無くなったら、それ以上は再取得しない', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [activeItem(1, '受信中の作品')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    const { result } = renderHook(() => useCollectedList());
    await flush();

    // 揃って active でなくなった応答（束の既定 = complete/pending とも null）
    mockGetOne.mockResolvedValueOnce(item(1, '受信中の作品'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS);
    });
    expect(mockGetOne).toHaveBeenCalledTimes(1);
    expect(result.current.items[0].fileSetGroups).toEqual([]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS * 3);
    });
    expect(mockGetOne).toHaveBeenCalledTimes(1);
  });

  it('タブが背面に回ると再取得が止まり、復帰で1回即時実行してから再開する', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [activeItem(1, '受信中の作品')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    mockGetOne.mockResolvedValue(activeItem(1, '受信中の作品'));
    renderHook(() => useCollectedList());
    await flush();

    act(() => setVisibility('hidden'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_ROW_REFRESH_MS * 3);
    });
    expect(mockGetOne).not.toHaveBeenCalled();

    await act(async () => {
      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetOne).toHaveBeenCalledTimes(1);
  });
});

describe('useCollectedList: 完了の合図（inbox）での受信中の行の取り直し', () => {
  class FakeEventSource implements ServerEventSourceLike {
    readyState = 0;
    close = vi.fn();
    private listeners = new Map<string, Array<(ev: Event) => void>>();
    addEventListener(type: string, l: (ev: Event) => void): void {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
    }
    fire(type: string, ev: Event): void {
      for (const l of this.listeners.get(type) ?? []) l(ev);
    }
  }

  let source: FakeEventSource;
  const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
  const fireInbox = () =>
    act(async () => {
      source.fire('inbox', new MessageEvent('inbox', { data: JSON.stringify({ origins: [] }) }));
      await vi.advanceTimersByTimeAsync(0);
    });

  beforeEach(() => {
    resetServerEventsForTest();
    source = new FakeEventSource();
    setEventSourceFactoryForTest(() => source);
    enableServerEvents();
  });

  afterEach(() => {
    resetServerEventsForTest();
  });

  it('合図が来たら受信中の行だけ取り直す（一覧は取り直さない）', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [activeItem(1, '受信中の作品')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    const { result } = renderHook(() => useCollectedList());
    await flush();

    mockGetOne.mockResolvedValueOnce(item(1, '受信完了'));
    await fireInbox();

    expect(mockGetOne).toHaveBeenCalledWith(1);
    expect(mockList).toHaveBeenCalledTimes(1);
    expect(result.current.items[0].payload.title).toBe('受信完了');
  });

  it('受信中の行が無ければ合図が来ても取り直さない', async () => {
    vi.useFakeTimers();
    mockList.mockResolvedValueOnce({
      items: [item(1, '完了済み')],
      total: 1,
      page: 1,
      pageSize: COLLECTED_PAGE_SIZE,
      counts: COUNTS
    });
    renderHook(() => useCollectedList());
    await flush();

    await fireInbox();

    expect(mockGetOne).not.toHaveBeenCalled();
    expect(mockList).toHaveBeenCalledTimes(1);
  });
});
