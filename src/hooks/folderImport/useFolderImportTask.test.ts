import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { TaskSnapshot } from '../../types/backgroundTasks';

const background = vi.hoisted(() => ({
  tasks: [] as unknown[],
  refresh: vi.fn(),
  cancel: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => background
}));

import { useFolderImportTask } from './useFolderImportTask';

const snapshot = (over: Partial<TaskSnapshot>): TaskSnapshot =>
  ({
    id: 'folder-import',
    label: 'フォルダのスキャン',
    status: 'running',
    startedAt: '2026-12-29T00:00:00.000Z',
    ...over
  }) as TaskSnapshot;

beforeEach(() => {
  background.tasks = [];
  vi.clearAllMocks();
});

describe('useFolderImportTask', () => {
  it('走っている処理の種類を返し、終わったら 1 回だけ知らせる', () => {
    const onFinished = vi.fn();
    background.tasks = [snapshot({}), { id: 'other', status: 'running' }];
    const { result, rerender } = renderHook(() => useFolderImportTask(onFinished));
    expect(result.current.running).toBe('scan');
    rerender();
    expect(onFinished).not.toHaveBeenCalled();
    background.tasks = [snapshot({ status: 'succeeded' })];
    rerender();
    rerender();
    expect(result.current.running).toBeNull();
    expect(onFinished.mock.calls).toEqual([['scan', background.tasks[0]]]);
  });

  it('開いたときに終わっていたものは知らせない', () => {
    const onFinished = vi.fn();
    background.tasks = [snapshot({ status: 'succeeded' })];
    renderHook(() => useFolderImportTask(onFinished));
    expect(onFinished).not.toHaveBeenCalled();
  });

  it('取得の合間に終わって別の処理が始まっていても、前の終わりを知らせる', () => {
    const onFinished = vi.fn();
    background.tasks = [snapshot({})];
    const { result, rerender } = renderHook(() => useFolderImportTask(onFinished));
    background.tasks = [
      snapshot({ label: 'フォルダからの取り込み', startedAt: '2026-12-29T00:01:00.000Z' })
    ];
    rerender();
    expect(onFinished.mock.calls).toEqual([['scan', null]]);
    expect(result.current.running).toBe('import');
  });

  it('開始に成功したら進捗の取得を始める。失敗したら投げる', async () => {
    const { result } = renderHook(() => useFolderImportTask(vi.fn()));
    await act(() => result.current.start(async () => snapshot({})));
    expect(background.refresh).toHaveBeenCalledTimes(1);
    await expect(
      result.current.start(() => Promise.reject(new Error('実行中です')))
    ).rejects.toThrow('実行中です');
    expect(background.refresh).toHaveBeenCalledTimes(1);
  });
});
