import { describe, it, expect } from 'vitest';
import { resolveDetailUploadState } from './detailUploadState';
import type { ProcessingInfo } from '../hooks/useProcessingStatus';

function local(overrides: Partial<ProcessingInfo>): ProcessingInfo {
  return { status: 'uploading', progress: 45, label: 'x', blocksAccess: true, ...overrides };
}

describe('resolveDetailUploadState', () => {
  it('自分のジョブも無くサーバーも null なら止めない', () => {
    expect(resolveDetailUploadState(null, null)).toEqual({ phase: null, label: '' });
  });

  it('自分の転送中のジョブがあれば % 付きで止める', () => {
    expect(resolveDetailUploadState(local({ progress: 45 }), null)).toEqual({
      phase: 'uploading',
      label: 'アップロード中 45%'
    });
  });

  it('自分の finalize 中のジョブは「ファイルを更新中…」', () => {
    expect(resolveDetailUploadState(local({ status: 'finalizing' }), null)).toEqual({
      phase: 'finalizing',
      label: 'ファイルを更新中…'
    });
  });

  // 取得した時点の詳細は古いことがある。手元のキューの方が新しいので、そちらを信じる
  it('自分のジョブが止めない状態（編集の転送中・失敗）なら、サーバーの値が残っていても止めない', () => {
    expect(resolveDetailUploadState(local({ blocksAccess: false }), 'uploading')).toEqual({
      phase: null,
      label: ''
    });
  });

  // 再選択待ちは、このタブにファイルが無く転送もしていない（別タブの転送中のジョブを
  // localStorage から復元した場合もこれになる）。進捗も古いので、サーバーの値を正とする
  it('自分のジョブが再選択待ちなら、サーバーの値で判定する', () => {
    const awaiting = local({ status: 'awaiting_resume', progress: 90 });
    expect(resolveDetailUploadState(awaiting, null)).toEqual({ phase: null, label: '' });
    expect(resolveDetailUploadState(awaiting, 'uploading')).toEqual({
      phase: 'uploading',
      label: 'アップロード中'
    });
  });

  it('自分のジョブが無ければサーバーの値で止める（% は分からないので出さない）', () => {
    expect(resolveDetailUploadState(null, 'uploading')).toEqual({
      phase: 'uploading',
      label: 'アップロード中'
    });
    expect(resolveDetailUploadState(null, 'finalizing')).toEqual({
      phase: 'finalizing',
      label: 'ファイルを更新中…'
    });
  });
});
