import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type {
  CollectedCompleteFileSet,
  CollectedFileSetGroup,
  CollectedFileSetGroupDetail,
  CollectedFilesDetail,
  CollectedItem,
  CollectedPendingFileSet
} from '../../../server/helpers/inbox/collectedDtoTypes';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';

vi.mock('../../services/api', () => ({
  api: {
    getCollectedFiles: vi.fn(),
    deleteCollectedFiles: vi.fn(),
    discardCollectedPendingFiles: vi.fn()
  }
}));

import { api } from '../../services/api';
import { ApiError } from '../../services/apiFetch';
import { PENDING_POLL_MS, useCollectedFileSets } from './useCollectedFileSets';

const mockGetFiles = vi.mocked(api.getCollectedFiles);
const mockDeleteFiles = vi.mocked(api.deleteCollectedFiles);
const mockDiscardPending = vi.mocked(api.discardCollectedPendingFiles);

/** jsdom の visibilityState は読み取り専用なので defineProperty で差し替えてイベントを撃つ */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

function completeSetOf(
  overrides: Partial<CollectedCompleteFileSet> = {}
): CollectedCompleteFileSet {
  return {
    setId: 1,
    kind: 'images',
    fileCount: 40,
    totalBytes: 1024,
    completedAt: '2026-09-24T10:45:00.000Z',
    imported: null,
    ...overrides
  };
}

function pendingSetOf(overrides: Partial<CollectedPendingFileSet> = {}): CollectedPendingFileSet {
  return {
    setId: 2,
    kind: 'images',
    fileCount: 40,
    totalBytes: 512,
    createdAt: '2026-09-24T10:45:00.000Z',
    active: false,
    stale: false,
    ...overrides
  };
}

/** 1 種類ぶんの束（complete / pending）から、一覧の群を組む（どちらも無ければ群なし） */
function itemOf(
  id: number,
  fileSets: Pick<CollectedFileSetGroup, 'complete' | 'pending'> = { complete: null, pending: null }
): CollectedItem {
  const { complete, pending } = fileSets;
  const kind = complete?.kind ?? pending?.kind;
  const fileSetGroups: CollectedFileSetGroup[] = kind ? [{ kind, complete, pending }] : [];
  return makeCollectedResolved({ collected: { id, fileSetGroups } }).collected;
}

function itemOfGroups(id: number, fileSetGroups: CollectedFileSetGroup[]): CollectedItem {
  return makeCollectedResolved({ collected: { id, fileSetGroups } }).collected;
}

/** complete / pending（1 種類ぶん）から groups を組む。複数種類は groups を直接渡す */
function detailOf(
  overrides: Partial<CollectedFileSetGroupDetail> & { groups?: CollectedFileSetGroupDetail[] } = {}
): CollectedFilesDetail {
  if (overrides.groups !== undefined) return { groups: overrides.groups };
  const { complete = null, pending = null } = overrides;
  const kind = complete?.kind ?? pending?.kind;
  return { groups: kind ? [{ kind, complete, pending }] : [] };
}

beforeEach(() => {
  vi.clearAllMocks();
  setVisibility('visible');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useCollectedFileSets', () => {
  it('complete も pending も無ければ取得しない（view は none）', () => {
    const { result } = renderHook(() => useCollectedFileSets(itemOf(1), vi.fn()));
    expect(mockGetFiles).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.detail).toBeNull();
    expect(result.current.groups).toEqual([]);
  });

  it('item が null なら取得しない', () => {
    const { result } = renderHook(() => useCollectedFileSets(null, vi.fn()));
    expect(mockGetFiles).not.toHaveBeenCalled();
    expect(result.current.groups).toEqual([]);
  });

  it('complete があれば取得し、detail が届くと view が ready になる', async () => {
    const detail = detailOf({ complete: { ...completeSetOf(), files: [], missing: [] } });
    mockGetFiles.mockResolvedValue(detail);
    const item = itemOf(1, { complete: completeSetOf(), pending: null });

    const { result } = renderHook(() => useCollectedFileSets(item, vi.fn()));
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockGetFiles).toHaveBeenCalledWith(1);
    expect(result.current.detail).toEqual(detail);
    expect(result.current.groups[0].view).toMatchObject({ kind: 'ready' });
  });

  it('選択を素早く切り替えると、古い（先に呼んだ）応答が遅れて届いても上書きしない', async () => {
    let resolveFirst: (value: CollectedFilesDetail) => void = () => {};
    mockGetFiles.mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const detail2 = detailOf({
      pending: { ...pendingSetOf({ setId: 20 }), received: 1, receivedBytes: 100, stale: false }
    });
    mockGetFiles.mockResolvedValueOnce(detail2);

    const item1 = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10 }) });
    const item2 = itemOf(2, { complete: null, pending: pendingSetOf({ setId: 20 }) });

    const { result, rerender } = renderHook(
      ({ current }) => useCollectedFileSets(current, vi.fn()),
      {
        initialProps: { current: item1 as CollectedItem | null }
      }
    );
    rerender({ current: item2 });
    await waitFor(() => expect(result.current.detail).toEqual(detail2));

    const detail1 = detailOf({
      pending: { ...pendingSetOf({ setId: 10 }), received: 5, receivedBytes: 200, stale: false }
    });
    resolveFirst(detail1);
    await new Promise((r) => setTimeout(r, 0));
    // 選択1（旧）の応答が遅れて届いても、選択2（現在）の結果のまま
    expect(result.current.detail).toEqual(detail2);
  });

  it('束が入れ替わる（setId が変わる）と取り直す', async () => {
    const detailA = detailOf({
      complete: { ...completeSetOf({ setId: 1 }), files: [], missing: [] }
    });
    const detailB = detailOf({
      complete: { ...completeSetOf({ setId: 2 }), files: [], missing: [] }
    });
    mockGetFiles.mockResolvedValueOnce(detailA).mockResolvedValueOnce(detailB);

    const { result, rerender } = renderHook(
      ({ current }) => useCollectedFileSets(current, vi.fn()),
      {
        initialProps: {
          current: itemOf(1, { complete: completeSetOf({ setId: 1 }), pending: null })
        }
      }
    );
    await waitFor(() => expect(result.current.detail).toEqual(detailA));

    rerender({ current: itemOf(1, { complete: completeSetOf({ setId: 2 }), pending: null }) });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.detail).toEqual(detailB));
    expect(mockGetFiles).toHaveBeenCalledTimes(2);
  });

  it('取得失敗で error に落ちる（detail は null のまま）', async () => {
    mockGetFiles.mockRejectedValue(new Error('取得失敗'));
    const item = itemOf(1, { complete: completeSetOf(), pending: null });
    const { result } = renderHook(() => useCollectedFileSets(item, vi.fn()));

    await waitFor(() => expect(result.current.error).toBe('取得失敗'));
    expect(result.current.detail).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('deleteComplete の成功で onChanged(id) を呼ぶ', async () => {
    mockDeleteFiles.mockResolvedValue(undefined);
    const onChanged = vi.fn();
    const item = itemOf(3, { complete: completeSetOf({ setId: 9 }), pending: null });
    const { result } = renderHook(() => useCollectedFileSets(item, onChanged));

    await act(async () => {
      await result.current.deleteComplete(9);
    });

    expect(mockDeleteFiles).toHaveBeenCalledWith(3, 9);
    expect(onChanged).toHaveBeenCalledWith(3);
    expect(result.current.opError).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('discardPending の成功で onChanged(id) を呼ぶ', async () => {
    mockDiscardPending.mockResolvedValue(undefined);
    const onChanged = vi.fn();
    const item = itemOf(4, { complete: null, pending: pendingSetOf() });
    const { result } = renderHook(() => useCollectedFileSets(item, onChanged));

    await act(async () => {
      await result.current.discardPending('images');
    });

    expect(mockDiscardPending).toHaveBeenCalledWith(4, 'images');
    expect(onChanged).toHaveBeenCalledWith(4);
  });

  it('deleteComplete が 409 で失敗したら opError を返しつつ onChanged も呼ぶ（最新を取り直させる）', async () => {
    mockDeleteFiles.mockRejectedValue(
      new ApiError(409, '指定した作品ファイルは既に入れ替わっています')
    );
    const onChanged = vi.fn();
    const item = itemOf(5, { complete: completeSetOf({ setId: 9 }), pending: null });
    const { result } = renderHook(() => useCollectedFileSets(item, onChanged));

    await act(async () => {
      await result.current.deleteComplete(9);
    });

    expect(result.current.opError).toBe('指定した作品ファイルは既に入れ替わっています');
    expect(onChanged).toHaveBeenCalledWith(5);
    expect(result.current.busy).toBe(false);
  });

  it('deleteComplete が 409 以外で失敗したら opError だけで onChanged は呼ばない', async () => {
    mockDeleteFiles.mockRejectedValue(new Error('サーバーエラー'));
    const onChanged = vi.fn();
    const item = itemOf(6, { complete: completeSetOf({ setId: 9 }), pending: null });
    const { result } = renderHook(() => useCollectedFileSets(item, onChanged));

    await act(async () => {
      await result.current.deleteComplete(9);
    });

    expect(result.current.opError).toBe('サーバーエラー');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('discardPending が失敗したら opError を返す（onChanged は呼ばない。破棄口は 409 を返さない）', async () => {
    mockDiscardPending.mockRejectedValue(new Error('破棄に失敗'));
    const onChanged = vi.fn();
    const item = itemOf(7, { complete: null, pending: pendingSetOf() });
    const { result } = renderHook(() => useCollectedFileSets(item, onChanged));

    await act(async () => {
      await result.current.discardPending('images');
    });

    expect(result.current.opError).toBe('破棄に失敗');
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('useCollectedFileSets: 通信中(active)の間の取り寄せ（進捗バーのリアルタイム化）', () => {
  // 偽タイマー下では RTL の waitFor がタイマーを進めないため、初回取得の解決は
  // advanceTimersByTimeAsync(0)（= マイクロタスクの flush）で待つ（useCollectedList.test.ts と同じ作法）
  const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

  it('通信中(active)のあいだだけ間隔ごとに取り寄せ、view の receivedBytes/totalBytes を差し替える', async () => {
    vi.useFakeTimers();
    const item = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: true }) });
    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 5, receivedBytes: 500 }
      })
    );
    const { result } = renderHook(() => useCollectedFileSets(item, vi.fn()));
    await flush();
    expect(mockGetFiles).toHaveBeenCalledTimes(1);
    expect(result.current.groups[0].view).toMatchObject({
      kind: 'receiving',
      receivedBytes: 500
    });

    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 20, receivedBytes: 2000 }
      })
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });

    expect(mockGetFiles).toHaveBeenCalledTimes(2);
    expect(mockGetFiles).toHaveBeenLastCalledWith(1);
    expect(result.current.groups[0].view).toMatchObject({
      kind: 'receiving',
      receivedBytes: 2000
    });
  });

  it('active でなければ間隔が経っても再取得しない（初回取得のみ）', async () => {
    vi.useFakeTimers();
    const item = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: false }) });
    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: false }), received: 5, receivedBytes: 500 }
      })
    );
    renderHook(() => useCollectedFileSets(item, vi.fn()));
    await flush();
    expect(mockGetFiles).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS * 3);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(1);
  });

  it('背面タブでは取り寄せを止め、復帰で1回即時実行してから再開する', async () => {
    vi.useFakeTimers();
    const item = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: true }) });
    mockGetFiles.mockResolvedValue(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 5, receivedBytes: 500 }
      })
    );
    renderHook(() => useCollectedFileSets(item, vi.fn()));
    await flush();
    expect(mockGetFiles).toHaveBeenCalledTimes(1);

    act(() => setVisibility('hidden'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS * 3);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(1);

    await act(async () => {
      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(2);
  });

  it('取り寄せた詳細で通信が止まった（active: true→false）と分かったら onChanged を1回呼び、取り寄せも止める', async () => {
    vi.useFakeTimers();
    const onChanged = vi.fn();
    const item = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: true }) });
    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 5, receivedBytes: 500 }
      })
    );
    renderHook(() => useCollectedFileSets(item, onChanged));
    await flush();
    expect(onChanged).not.toHaveBeenCalled();

    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: {
          ...pendingSetOf({ setId: 10, active: false }),
          received: 40,
          receivedBytes: 4000
        }
      })
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledWith(1);
    expect(mockGetFiles).toHaveBeenCalledTimes(2);

    // 取り寄せ自体も止まっている（それ以上は呼ばれない）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS * 3);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(2);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('取り寄せた詳細で pending が消えていたら（完了）onChanged を呼ぶ', async () => {
    vi.useFakeTimers();
    const onChanged = vi.fn();
    const item = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: true }) });
    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 5, receivedBytes: 500 }
      })
    );
    renderHook(() => useCollectedFileSets(item, onChanged));
    await flush();

    mockGetFiles.mockResolvedValueOnce(detailOf({ complete: null, pending: null }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('取り寄せた詳細で setId が変わっていたら（束の入れ替わり）onChanged を呼ぶ', async () => {
    vi.useFakeTimers();
    const onChanged = vi.fn();
    const item = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: true }) });
    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 5, receivedBytes: 500 }
      })
    );
    renderHook(() => useCollectedFileSets(item, onChanged));
    await flush();

    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 99, active: true }), received: 1, receivedBytes: 10 }
      })
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('取り寄せ中に選択が変わったら、遅れて届いた応答を捨てる', async () => {
    vi.useFakeTimers();
    const item1 = itemOf(1, { complete: null, pending: pendingSetOf({ setId: 10, active: true }) });
    const item2 = itemOf(2, {
      complete: null,
      pending: pendingSetOf({ setId: 20, active: false })
    });

    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 5, receivedBytes: 500 }
      })
    );
    const { result, rerender } = renderHook(
      ({ current }) => useCollectedFileSets(current, vi.fn()),
      { initialProps: { current: item1 as CollectedItem | null } }
    );
    await flush();
    expect(mockGetFiles).toHaveBeenCalledTimes(1);

    // ポーリングの2回目を保留させたまま選択を切り替える
    let resolvePoll: (value: CollectedFilesDetail) => void = () => {};
    mockGetFiles.mockImplementationOnce(() => new Promise((resolve) => (resolvePoll = resolve)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(2);

    mockGetFiles.mockResolvedValueOnce(
      detailOf({
        pending: {
          ...pendingSetOf({ setId: 20, active: false }),
          received: 40,
          receivedBytes: 4000
        }
      })
    );
    rerender({ current: item2 });
    await flush();
    expect(result.current.detail?.groups[0].pending?.setId).toBe(20);

    // 選択1（旧）の遅れたポーリング応答が届いても、選択2（現在）の結果を上書きしない
    resolvePoll(
      detailOf({
        pending: { ...pendingSetOf({ setId: 10, active: true }), received: 6, receivedBytes: 600 }
      })
    );
    await flush();
    expect(result.current.detail?.groups[0].pending?.setId).toBe(20);
  });
});

describe('useCollectedFileSets: 複数の種類', () => {
  const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

  const audioComplete = completeSetOf({ setId: 5, kind: 'audio', fileCount: 2 });
  const videoPending = pendingSetOf({ setId: 6, kind: 'video', active: true });
  const groups: CollectedFileSetGroup[] = [
    { kind: 'images', complete: completeSetOf({ setId: 1 }), pending: null },
    { kind: 'video', complete: null, pending: videoPending },
    { kind: 'audio', complete: audioComplete, pending: null }
  ];

  function videoDetail(active: boolean, setId = 6): CollectedFilesDetail {
    return detailOf({
      groups: [
        {
          kind: 'video',
          complete: null,
          pending: {
            ...pendingSetOf({ setId, kind: 'video', active }),
            received: 1,
            receivedBytes: 100
          }
        }
      ]
    });
  }

  it('群ごとの view を一覧の順に返し、completeSetId を添える', async () => {
    mockGetFiles.mockResolvedValue(detailOf({ groups: [] }));
    const { result } = renderHook(() => useCollectedFileSets(itemOfGroups(1, groups), vi.fn()));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.groups.map((g) => [g.kind, g.view.kind, g.completeSetId])).toEqual([
      ['images', 'ready', 1],
      ['video', 'receiving', null],
      ['audio', 'ready', 5]
    ]);
  });

  it('discardPending(kind) はその kind 付きで API を呼ぶ', async () => {
    mockGetFiles.mockResolvedValue(detailOf({ groups: [] }));
    mockDiscardPending.mockResolvedValue(undefined);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useCollectedFileSets(itemOfGroups(4, groups), onChanged));
    await act(async () => {
      await result.current.discardPending('video');
    });
    expect(mockDiscardPending).toHaveBeenCalledWith(4, 'video');
    expect(onChanged).toHaveBeenCalledWith(4);
  });

  it('どれかの群が通信中なら取り寄せを続け、その kind の受信途中が消えたら止めて onChanged', async () => {
    vi.useFakeTimers();
    const onChanged = vi.fn();
    mockGetFiles.mockResolvedValueOnce(videoDetail(true));
    renderHook(() => useCollectedFileSets(itemOfGroups(1, groups), onChanged));
    await flush();

    mockGetFiles.mockResolvedValueOnce(videoDetail(true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(2);
    expect(onChanged).not.toHaveBeenCalled();

    mockGetFiles.mockResolvedValueOnce(detailOf({ groups: [] }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS * 3);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(3);
  });

  it('通信中の群が無ければ取り寄せない（完了だけの群）', async () => {
    vi.useFakeTimers();
    mockGetFiles.mockResolvedValue(detailOf({ groups: [] }));
    const done = [groups[0], groups[2]];
    renderHook(() => useCollectedFileSets(itemOfGroups(1, done), vi.fn()));
    await flush();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_POLL_MS * 3);
    });
    expect(mockGetFiles).toHaveBeenCalledTimes(1);
  });
});
