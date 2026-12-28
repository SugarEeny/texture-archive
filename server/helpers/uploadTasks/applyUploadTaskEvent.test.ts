import { describe, expect, it } from 'vitest';
import { applyUploadTaskEvent, type UploadTaskState } from './applyUploadTaskEvent';
import type { UploadTaskEvent, UploadTaskStatus } from './uploadTaskTypes';

const NOW = new Date('2026-11-21T00:00:00Z');

function state(status: UploadTaskStatus, over: Partial<UploadTaskState> = {}): UploadTaskState {
  return {
    status,
    progress: 40,
    errorMessage: null,
    errorCode: null,
    finishedAt: ['completed', 'failed', 'cancelled'].includes(status) ? new Date(0) : null,
    ...over
  };
}

function run(
  status: UploadTaskStatus,
  event: UploadTaskEvent,
  over: Partial<UploadTaskState> = {}
) {
  return applyUploadTaskEvent(state(status, over), event, NOW);
}

const CLIENT_OWNED: UploadTaskStatus[] = ['queued', 'uploading', 'paused'];
const SERVER_OR_DONE: UploadTaskStatus[] = ['finalizing', 'completed', 'failed', 'cancelled'];

describe('applyUploadTaskEvent: クライアントのイベント', () => {
  it('started / resumed は uploading にする', () => {
    expect(run('queued', { type: 'started' })).toEqual({
      kind: 'applied',
      patch: { status: 'uploading' }
    });
    expect(run('paused', { type: 'resumed' })).toEqual({
      kind: 'applied',
      patch: { status: 'uploading' }
    });
  });

  it('paused は uploading から paused へ。二重は無視', () => {
    expect(run('uploading', { type: 'paused' })).toEqual({
      kind: 'applied',
      patch: { status: 'paused' }
    });
    expect(run('paused', { type: 'paused' })).toEqual({ kind: 'ignored' });
  });

  it('progress は 0〜100 に丸めて進捗だけ更新する', () => {
    expect(run('uploading', { type: 'progress', progress: 55.4 })).toEqual({
      kind: 'applied',
      patch: { progress: 55 }
    });
    expect(run('uploading', { type: 'progress', progress: 250 })).toEqual({
      kind: 'applied',
      patch: { progress: 100 }
    });
    expect(run('uploading', { type: 'progress', progress: -3 })).toEqual({
      kind: 'applied',
      patch: { progress: 0 }
    });
  });

  it('upload_failed は failed + finishedAt', () => {
    expect(run('uploading', { type: 'upload_failed', message: '通信エラー' })).toEqual({
      kind: 'applied',
      patch: { status: 'failed', errorMessage: '通信エラー', errorCode: null, finishedAt: NOW }
    });
  });

  it('already_imported は completed + errorCode', () => {
    expect(run('queued', { type: 'already_imported' })).toEqual({
      kind: 'applied',
      patch: {
        status: 'completed',
        progress: 100,
        errorMessage: null,
        errorCode: 'already_imported',
        finishedAt: NOW
      }
    });
  });

  it('cancelled は未終了だけ cancelled にする', () => {
    for (const s of CLIENT_OWNED) {
      expect(run(s, { type: 'cancelled' })).toEqual({
        kind: 'applied',
        patch: { status: 'cancelled', finishedAt: NOW }
      });
    }
  });

  it('heartbeat は未終了なら空の patch、終了後は無視', () => {
    expect(run('uploading', { type: 'heartbeat' })).toEqual({ kind: 'applied', patch: {} });
    expect(run('completed', { type: 'heartbeat' })).toEqual({ kind: 'ignored' });
  });
});

describe('applyUploadTaskEvent: retried', () => {
  it('failed を queued に戻し finishedAt と errorCode を消す', () => {
    expect(
      run('failed', { type: 'retried' }, { errorMessage: 'x', errorCode: 'abandoned' })
    ).toEqual({
      kind: 'applied',
      patch: {
        status: 'queued',
        progress: 0,
        errorMessage: null,
        errorCode: null,
        finishedAt: null
      }
    });
  });

  it('completed / cancelled / 進行中には効かない', () => {
    for (const s of ['completed', 'cancelled', 'uploading', 'finalizing'] as const) {
      expect(run(s, { type: 'retried' })).toEqual({ kind: 'ignored' });
    }
  });
});

describe('applyUploadTaskEvent: サーバーが確定した状態を守る', () => {
  const clientEvents: UploadTaskEvent[] = [
    { type: 'started' },
    { type: 'paused' },
    { type: 'resumed' },
    { type: 'progress', progress: 10 },
    { type: 'upload_failed' },
    { type: 'already_imported' },
    { type: 'cancelled' },
    { type: 'heartbeat' }
  ];

  it('finalizing 以降はクライアントの申告を無視する', () => {
    for (const s of SERVER_OR_DONE) {
      for (const e of clientEvents) {
        expect(run(s, e), `${s} / ${e.type}`).toEqual({ kind: 'ignored' });
      }
    }
  });
});

describe('applyUploadTaskEvent: サーバーのイベント', () => {
  it('どの状態からでも適用される', () => {
    const all: UploadTaskStatus[] = [...CLIENT_OWNED, ...SERVER_OR_DONE];
    for (const s of all) {
      expect(run(s, { type: 'finalize_started' }).kind).toBe('applied');
      expect(run(s, { type: 'finalize_succeeded' }).kind).toBe('applied');
      expect(run(s, { type: 'finalize_failed', message: 'x' }).kind).toBe('applied');
    }
  });

  it('finalize_started は finishedAt を null に戻す', () => {
    expect(run('failed', { type: 'finalize_started' })).toEqual({
      kind: 'applied',
      patch: {
        status: 'finalizing',
        progress: 100,
        errorMessage: null,
        errorCode: null,
        finishedAt: null
      }
    });
  });

  it('finalize_succeeded は completed + finishedAt', () => {
    expect(run('finalizing', { type: 'finalize_succeeded' })).toEqual({
      kind: 'applied',
      patch: {
        status: 'completed',
        progress: 100,
        errorMessage: null,
        errorCode: null,
        finishedAt: NOW
      }
    });
  });

  it('finalize_succeeded に結果が付いていれば bookmarkResultJson を載せる', () => {
    const bookmarkResult = {
      carried: { sameName: 1, hash: 0, singleFile: 0 },
      deleted: 0,
      deletedItems: [],
      carriedItems: [],
      others: { carried: 0, deleted: 0 }
    };
    const t = run('finalizing', { type: 'finalize_succeeded', bookmarkResult });
    expect(t.kind === 'applied' && t.patch.bookmarkResultJson).toBe(JSON.stringify(bookmarkResult));
  });

  it('finalize_failed は message と errorCode を載せる', () => {
    expect(
      run('finalizing', {
        type: 'finalize_failed',
        message: '壊れた',
        errorCode: 'server_restarted'
      })
    ).toEqual({
      kind: 'applied',
      patch: {
        status: 'failed',
        errorMessage: '壊れた',
        errorCode: 'server_restarted',
        finishedAt: NOW
      }
    });
  });
});
