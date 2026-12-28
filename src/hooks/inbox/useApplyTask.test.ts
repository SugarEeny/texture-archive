import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { TaskSnapshot } from '../../types/backgroundTasks';

const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('../../contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, cancel: mockCancel })
}));

import { useApplyTask } from './useApplyTask';

function makeTask(over: Partial<TaskSnapshot> = {}): TaskSnapshot {
  return {
    id: 'inbox-apply',
    label: '採録の一括反映',
    status: 'running',
    done: 1,
    total: 10,
    steps: [],
    detail: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: null,
    etaMs: null,
    failures: [],
    failureCount: 0,
    summary: null,
    counters: [],
    recent: [],
    ...over
  };
}

beforeEach(() => {
  mockTasks = [];
  mockCancel.mockReset();
});

describe('useApplyTask', () => {
  it('snapshot がまだ無く、この場で開始していないなら idle', () => {
    const { result } = renderHook(() => useApplyTask(false));
    expect(result.current.status).toBe('idle');
    expect(result.current.task).toBeNull();
  });

  it('snapshot がまだ無くても、この場で開始したなら running 扱いにする', () => {
    const { result } = renderHook(() => useApplyTask(true));
    expect(result.current.status).toBe('running');
    expect(result.current.task).toBeNull();
  });

  it('tasks に inbox-apply の running snapshot があれば、それを running として返す', () => {
    mockTasks = [makeTask({ status: 'running' })];
    const { result } = renderHook(() => useApplyTask(false));
    expect(result.current.status).toBe('running');
    expect(result.current.task?.id).toBe('inbox-apply');
  });

  it('サーバの status を succeeded→done / failed→failed / canceled→cancelled に写す', () => {
    mockTasks = [makeTask({ status: 'succeeded' })];
    expect(renderHook(() => useApplyTask(false)).result.current.status).toBe('done');

    mockTasks = [makeTask({ status: 'failed' })];
    expect(renderHook(() => useApplyTask(false)).result.current.status).toBe('failed');

    mockTasks = [makeTask({ status: 'canceled' })];
    expect(renderHook(() => useApplyTask(false)).result.current.status).toBe('cancelled');
  });

  it('cancel は useBackgroundTasks().cancel を inbox-apply の id で呼ぶ', async () => {
    mockTasks = [makeTask({ status: 'running' })];
    const { result } = renderHook(() => useApplyTask(false));
    await result.current.cancel();
    expect(mockCancel).toHaveBeenCalledWith('inbox-apply');
  });
});
