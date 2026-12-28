import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// useUploadQueue をモック
const mockJobs: import('../contexts/UploadQueueContext').UploadJob[] = [];
vi.mock('./useUploadQueue', () => ({
  useUploadQueue: () => ({ jobs: mockJobs })
}));

import { useProcessingStatus } from './useProcessingStatus';
import type { UploadJob } from '../contexts/UploadQueueContext';

function makeJob(overrides: Partial<UploadJob> = {}): UploadJob {
  return {
    id: 'job-1',
    contentId: 42,
    contentTitle: 'テスト',
    fileSlots: [],
    contentTypeId: null,
    mode: 'create',
    status: 'uploading',
    progress: 0,
    error: null,
    createdAt: new Date(),
    ...overrides
  };
}

describe('useProcessingStatus', () => {
  beforeEach(() => {
    mockJobs.length = 0;
  });

  it('該当ジョブなしの場合 null を返す', () => {
    const { result } = renderHook(() => useProcessingStatus(99));
    expect(result.current).toBeNull();
  });

  it('contentId が undefined の場合 null を返す', () => {
    mockJobs.push(makeJob());
    const { result } = renderHook(() => useProcessingStatus(undefined));
    expect(result.current).toBeNull();
  });

  it('contentId が一致しないジョブは null を返す', () => {
    mockJobs.push(makeJob({ contentId: 99 }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current).toBeNull();
  });

  it('pending ジョブで正しい label と progress を返す', () => {
    mockJobs.push(makeJob({ status: 'pending', progress: 0 }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current).not.toBeNull();
    expect(result.current!.status).toBe('pending');
    expect(result.current!.progress).toBe(0);
    expect(result.current!.label).toBe('待機中');
  });

  it('uploading ジョブで進捗付きラベルを返す', () => {
    mockJobs.push(makeJob({ status: 'uploading', progress: 45 }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current!.status).toBe('uploading');
    expect(result.current!.progress).toBe(45);
    expect(result.current!.label).toBe('アップロード中 45%…');
  });

  it('finalizing ジョブで progress 100 と正しいラベルを返す', () => {
    mockJobs.push(makeJob({ status: 'finalizing', progress: 100 }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current!.status).toBe('finalizing');
    expect(result.current!.progress).toBe(100);
    expect(result.current!.label).toBe('仕上げ中…');
  });

  it('awaiting_resume ジョブで正しいラベルを返す', () => {
    mockJobs.push(makeJob({ status: 'awaiting_resume', progress: 0 }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current!.status).toBe('awaiting_resume');
    expect(result.current!.label).toBe('ファイル再選択待ち');
  });

  it('failed ジョブで正しいラベルを返す', () => {
    mockJobs.push(makeJob({ status: 'failed', error: 'timeout' }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current!.status).toBe('failed');
    expect(result.current!.label).toBe('失敗');
  });

  it('複数ジョブがある場合、contentId が一致する最新のものを返す', () => {
    mockJobs.push(makeJob({ id: 'j1', contentId: 1, status: 'uploading', progress: 30 }));
    mockJobs.push(makeJob({ id: 'j2', contentId: 42, status: 'finalizing', progress: 100 }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current!.status).toBe('finalizing');
  });
});

// サーバーの単品ガード（contentBusyGuard）と同じ条件。新規は作成から完了まで、編集はファイルを入れ替える finalize の間だけ開けない
describe('useProcessingStatus - blocksAccess', () => {
  beforeEach(() => {
    mockJobs.length = 0;
  });

  it.each([
    ['create', 'pending', true],
    ['create', 'uploading', true],
    ['create', 'paused', true],
    ['create', 'awaiting_resume', true],
    ['create', 'finalizing', true],
    ['create', 'failed', false],
    ['edit', 'pending', false],
    ['edit', 'uploading', false],
    ['edit', 'paused', false],
    ['edit', 'awaiting_resume', false],
    ['edit', 'finalizing', true],
    ['edit', 'failed', false]
  ] as const)('%s / %s → %s', (mode, status, expected) => {
    mockJobs.push(makeJob({ mode, status }));
    const { result } = renderHook(() => useProcessingStatus(42));
    expect(result.current!.blocksAccess).toBe(expected);
  });
});
