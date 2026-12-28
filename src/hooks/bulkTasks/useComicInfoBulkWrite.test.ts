import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const mockRefresh = vi.fn();
const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, refresh: mockRefresh, cancel: mockCancel })
}));
vi.mock('@/services/api', () => ({
  api: { getComicInfoBulkStatus: vi.fn(), startComicInfoBulkWrite: vi.fn() }
}));

import { api } from '@/services/api';
import { useComicInfoBulkWrite, TRY_FIRST_LIMIT } from './useComicInfoBulkWrite';
import type { ComicInfoBulkStatus, TaskSnapshot } from '@/types/backgroundTasks';

const status = (over: Partial<ComicInfoBulkStatus> = {}): ComicInfoBulkStatus => ({
  total: 30,
  pendingTotal: 20,
  alreadyWrittenTotal: 10,
  sampleTitles: ['作品A', '作品B'],
  ...over
});

const runningTask: TaskSnapshot = {
  id: 'comic-info-bulk-write',
  label: 'ComicInfo の一括書き込み',
  status: 'running',
  done: 1,
  total: 20,
  steps: [],
  detail: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: null,
  etaMs: null,
  failures: [],
  failureCount: 0,
  summary: null,
  counters: [],
  recent: []
};

beforeEach(() => {
  mockTasks = [];
  mockRefresh.mockReset();
  mockCancel.mockReset().mockResolvedValue(undefined);
  vi.mocked(api.getComicInfoBulkStatus).mockReset().mockResolvedValue(status());
  vi.mocked(api.startComicInfoBulkWrite).mockReset().mockResolvedValue(runningTask);
});

describe('useComicInfoBulkWrite', () => {
  it('マウント時に status を取る', async () => {
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());
    expect(api.getComicInfoBulkStatus).toHaveBeenCalledTimes(1);
    expect(result.current.status?.total).toBe(30);
  });

  it('mode で targetCount が切り替わる', async () => {
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    expect(result.current.targetCount).toBe(20); // 既定 pending
    act(() => result.current.setMode('all'));
    expect(result.current.targetCount).toBe(30);
  });

  it('running 中は canStart が false', async () => {
    mockTasks = [runningTask];
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());
    expect(result.current.canStart).toBe(false);
  });

  it('対象が 0 件なら canStart が false', async () => {
    vi.mocked(api.getComicInfoBulkStatus).mockResolvedValue(status({ total: 0, pendingTotal: 0 }));
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());
    expect(result.current.canStart).toBe(false);
  });

  it('start は mode/overwriteForeign を渡し、limit は tryFirst の時だけ付く', async () => {
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    await waitFor(() => expect(api.startComicInfoBulkWrite).toHaveBeenCalled());
    expect(api.startComicInfoBulkWrite).toHaveBeenLastCalledWith({
      mode: 'pending',
      overwriteForeign: false
    });
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());

    act(() => result.current.setTryFirst(true));
    act(() => result.current.start());
    await waitFor(() => expect(api.startComicInfoBulkWrite).toHaveBeenCalledTimes(2));
    expect(api.startComicInfoBulkWrite).toHaveBeenLastCalledWith({
      mode: 'pending',
      overwriteForeign: false,
      limit: TRY_FIRST_LIMIT
    });
  });

  it('tryFirstLimit を変えると start の limit に反映される', async () => {
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.setTryFirst(true));
    act(() => result.current.setTryFirstLimit(3));
    act(() => result.current.start());

    await waitFor(() => expect(api.startComicInfoBulkWrite).toHaveBeenCalled());
    expect(api.startComicInfoBulkWrite).toHaveBeenLastCalledWith({
      mode: 'pending',
      overwriteForeign: false,
      limit: 3
    });
  });

  it('tryFirstLimit が 1 未満なら canStart は false（丸めずに止める）', async () => {
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.setTryFirst(true));
    act(() => result.current.setTryFirstLimit(0));
    expect(result.current.canStart).toBe(false);
  });

  it('開始に失敗したら文言を error に入れる（409 想定）', async () => {
    vi.mocked(api.startComicInfoBulkWrite).mockRejectedValue(
      new Error('他の書き込み処理が進行中です。しばらくして再度お試しください。')
    );
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    await waitFor(() =>
      expect(result.current.error).toBe(
        '他の書き込み処理が進行中です。しばらくして再度お試しください。'
      )
    );
  });

  it('finishedAt が変わると status を取り直す', async () => {
    mockTasks = [{ ...runningTask, status: 'succeeded', finishedAt: '2026-01-01T00:10:00.000Z' }];
    const { rerender } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(api.getComicInfoBulkStatus).toHaveBeenCalledTimes(1));

    mockTasks = [{ ...runningTask, status: 'succeeded', finishedAt: '2026-01-01T00:20:00.000Z' }];
    rerender();
    await waitFor(() => expect(api.getComicInfoBulkStatus).toHaveBeenCalledTimes(2));
  });

  it('task が無ければ done/total/detail は 0/0/null', async () => {
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    expect(result.current.done).toBe(0);
    expect(result.current.total).toBe(0);
    expect(result.current.detail).toBeNull();
  });

  it('task があれば done/total/detail をそのまま返す', async () => {
    mockTasks = [{ ...runningTask, done: 3, total: 12, detail: '灰色のメモ' }];
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    expect(result.current.done).toBe(3);
    expect(result.current.total).toBe(12);
    expect(result.current.detail).toBe('灰色のメモ');
  });

  it('cancel はタスクを中断して refresh する', async () => {
    mockTasks = [runningTask];
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.cancel());
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('comic-info-bulk-write'));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('中断に失敗したら error に文言が入る', async () => {
    mockTasks = [runningTask];
    mockCancel.mockRejectedValue(new Error('中断できませんでした'));
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.cancel());
    await waitFor(() => expect(result.current.error).toBe('中断できませんでした'));
  });

  it('start 中は cancel が中断 API を呼ばない（busy ガード）', async () => {
    let resolveStart: (() => void) | undefined;
    vi.mocked(api.startComicInfoBulkWrite).mockReturnValue(
      new Promise((resolve) => {
        resolveStart = () => resolve(runningTask);
      })
    );
    const { result } = renderHook(() => useComicInfoBulkWrite());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    expect(result.current.busy).toBe(true);

    act(() => result.current.cancel());
    expect(mockCancel).not.toHaveBeenCalled();

    resolveStart?.();
    await waitFor(() => expect(result.current.busy).toBe(false));
  });
});
