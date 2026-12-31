import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const mockRefresh = vi.fn();
const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, refresh: mockRefresh, cancel: mockCancel })
}));
vi.mock('@/services/api', () => ({
  api: { getDiffGroupScanStatus: vi.fn(), startDiffGroupScan: vi.fn() }
}));

import { api } from '@/services/api';
import { useDiffGroupScan } from './useDiffGroupScan';
import type { DiffGroupScanStatus, TaskSnapshot } from '@/types/backgroundTasks';

const status = (over: Partial<DiffGroupScanStatus> = {}): DiffGroupScanStatus => ({
  pending: 12,
  edited: 3,
  total: 15,
  ...over
});

const runningTask: TaskSnapshot = {
  id: 'diff-group-scan',
  label: '差分グループのスキャン',
  status: 'running',
  done: 1,
  total: 5,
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
  vi.mocked(api.getDiffGroupScanStatus).mockReset().mockResolvedValue(status());
  vi.mocked(api.startDiffGroupScan)
    .mockReset()
    .mockResolvedValue({ task: runningTask, targets: 12 });
});

describe('useDiffGroupScan', () => {
  it('マウント時に status を取る', async () => {
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());
    expect(api.getDiffGroupScanStatus).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({ pending: 12, edited: 3, total: 15 });
  });

  it('走行中は canStart が false', async () => {
    mockTasks = [runningTask];
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());
    expect(result.current.canStart).toBe(false);
    expect(result.current.running).toBe(true);
  });

  it('対象が 0 件なら canStart が false', async () => {
    vi.mocked(api.getDiffGroupScanStatus).mockResolvedValue(status({ pending: 0, total: 0 }));
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());
    expect(result.current.canStart).toBe(false);
  });

  it('includeEdited が OFF なら pending、ON なら total を対象件数にする', async () => {
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    expect(result.current.targetCount).toBe(12);
    act(() => result.current.setIncludeEdited(true));
    expect(result.current.targetCount).toBe(15);
  });

  it('start は includeEdited を body に送る', async () => {
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    await waitFor(() => expect(api.startDiffGroupScan).toHaveBeenCalled());
    expect(api.startDiffGroupScan).toHaveBeenLastCalledWith({ includeEdited: false });
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());

    act(() => result.current.setIncludeEdited(true));
    act(() => result.current.start());
    await waitFor(() => expect(api.startDiffGroupScan).toHaveBeenCalledTimes(2));
    expect(api.startDiffGroupScan).toHaveBeenLastCalledWith({ includeEdited: true });
  });

  it('200 で task: null なら「対象がありません」を message に入れ、refresh しない', async () => {
    vi.mocked(api.startDiffGroupScan).mockResolvedValue({ task: null, targets: 0 });
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    await waitFor(() => expect(result.current.message).toBe('対象がありません'));
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('開始に失敗したら文言を error に入れる（409 想定）', async () => {
    vi.mocked(api.startDiffGroupScan).mockRejectedValue(
      new Error('差分グループのスキャンは既に実行中です')
    );
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    await waitFor(() =>
      expect(result.current.error).toBe('差分グループのスキャンは既に実行中です')
    );
  });

  it('finishedAt が変わると status を取り直す', async () => {
    mockTasks = [{ ...runningTask, status: 'succeeded', finishedAt: '2026-01-01T00:10:00.000Z' }];
    const { rerender } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(api.getDiffGroupScanStatus).toHaveBeenCalledTimes(1));

    mockTasks = [{ ...runningTask, status: 'succeeded', finishedAt: '2026-01-01T00:20:00.000Z' }];
    rerender();
    await waitFor(() => expect(api.getDiffGroupScanStatus).toHaveBeenCalledTimes(2));
  });

  it('二重開始を busy で防ぐ', async () => {
    let resolveStart: (() => void) | undefined;
    vi.mocked(api.startDiffGroupScan).mockReturnValue(
      new Promise((resolve) => {
        resolveStart = () => resolve({ task: runningTask, targets: 12 });
      })
    );
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.start());
    expect(result.current.busy).toBe(true);

    act(() => result.current.start());
    expect(api.startDiffGroupScan).toHaveBeenCalledTimes(1);

    resolveStart?.();
    await waitFor(() => expect(result.current.busy).toBe(false));
  });

  it('cancel はタスクを中断して refresh する', async () => {
    mockTasks = [runningTask];
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    act(() => result.current.cancel());
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('diff-group-scan'));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('task が無ければ done/total/detail は 0/0/null', async () => {
    const { result } = renderHook(() => useDiffGroupScan());
    await waitFor(() => expect(result.current.status).not.toBeNull());

    expect(result.current.done).toBe(0);
    expect(result.current.total).toBe(0);
    expect(result.current.detail).toBeNull();
  });
});
