import { describe, it, expect } from 'vitest';
import { jobProgressView, remoteProgressView } from './taskProgressView';
import { createJob, type UploadJob } from '../../contexts/uploadQueueJobs';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';

function job(over: Partial<UploadJob>): UploadJob {
  return {
    ...createJob({ contentId: 1, contentTitle: 't', fileSlots: [], contentTypeId: null }),
    ...over
  };
}

describe('jobProgressView', () => {
  it('送信中は primary と割合、一時停止は muted', () => {
    expect(jobProgressView(job({ status: 'uploading', progress: 42 }))).toMatchObject({
      label: '送信中',
      tone: 'primary',
      progress: 42
    });
    expect(jobProgressView(job({ status: 'paused', progress: 42 }))).toMatchObject({
      label: '一時停止',
      tone: 'muted',
      progress: 42
    });
  });

  it('仕上げ中は工程名を添える。工程が未着なら割合を出さない', () => {
    const fp = { step: 'hashing' as const, done: 120, total: 340, slotOrdinal: 1, slotCount: 1 };
    expect(
      jobProgressView(job({ status: 'finalizing', progress: 35, finalizeProgress: fp }))
    ).toEqual({
      label: '仕上げ中',
      tone: 'primary',
      progress: 35,
      stepText: 'ハッシュを計算中 120/340'
    });
    expect(jobProgressView(job({ status: 'finalizing', progress: 100 })).progress).toBeNull();
  });

  it('失敗は destructive、再選択待ちは warning、待機中は muted', () => {
    expect(jobProgressView(job({ status: 'failed' })).tone).toBe('destructive');
    expect(jobProgressView(job({ status: 'awaiting_resume' }))).toMatchObject({
      label: '再選択待ち',
      tone: 'warning'
    });
    expect(jobProgressView(job({ status: 'pending' }))).toMatchObject({
      label: '待機中',
      tone: 'muted'
    });
  });
});

describe('remoteProgressView', () => {
  it('DTO の progress を使う', () => {
    expect(
      remoteProgressView(createMockUploadTask({ status: 'uploading', progress: 64 }), false)
    ).toMatchObject({ label: '送信中', tone: 'primary', progress: 64 });
  });

  it('応答なしは状態名より優先して warning', () => {
    expect(
      remoteProgressView(createMockUploadTask({ status: 'uploading', progress: 64 }), true)
    ).toMatchObject({ label: '応答なし', tone: 'warning' });
  });

  it('仕上げ中は割合を出さない', () => {
    expect(
      remoteProgressView(createMockUploadTask({ status: 'finalizing' }), false).progress
    ).toBeNull();
  });
});
