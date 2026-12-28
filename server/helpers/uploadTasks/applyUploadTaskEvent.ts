import type { UploadTaskErrorCode, UploadTaskEvent, UploadTaskStatus } from './uploadTaskTypes';

/** 遷移の判断に要る列だけ */
export interface UploadTaskState {
  status: string;
  progress: number;
  errorMessage: string | null;
  errorCode: string | null;
  finishedAt: Date | null;
}

export interface UploadTaskPatch {
  status?: UploadTaskStatus;
  progress?: number;
  errorMessage?: string | null;
  errorCode?: UploadTaskErrorCode | null;
  finishedAt?: Date | null;
  bookmarkResultJson?: string;
}

export type UploadTaskTransition =
  { kind: 'applied'; patch: UploadTaskPatch } | { kind: 'ignored' };

const IGNORED: UploadTaskTransition = { kind: 'ignored' };
/** クライアントがまだ握っている状態（finalizing 以降はサーバーが確定する） */
const CLIENT_OWNED = ['queued', 'uploading', 'paused'];

function applied(patch: UploadTaskPatch): UploadTaskTransition {
  return { kind: 'applied', patch };
}

function fail(
  message: string | null,
  errorCode: UploadTaskErrorCode | null,
  now: Date
): UploadTaskTransition {
  return applied({ status: 'failed', errorMessage: message, errorCode, finishedAt: now });
}

function applyServerEvent(
  event: Extract<UploadTaskEvent, { type: `finalize_${string}` }>,
  now: Date
): UploadTaskTransition {
  switch (event.type) {
    case 'finalize_started':
      return applied({
        status: 'finalizing',
        progress: 100,
        errorMessage: null,
        errorCode: null,
        finishedAt: null
      });
    case 'finalize_succeeded':
      return applied({
        status: 'completed',
        progress: 100,
        errorMessage: null,
        errorCode: null,
        finishedAt: now,
        ...(event.bookmarkResult
          ? { bookmarkResultJson: JSON.stringify(event.bookmarkResult) }
          : {})
      });
    case 'finalize_failed':
      return fail(event.message, event.errorCode ?? null, now);
  }
}

/**
 * 状態遷移の純粋関数。受け付けない遷移は 'ignored'（ルートは 200 で返す）。
 * サーバーのイベントはどの状態からでも適用し、finalizing 以降はクライアントの申告で上書きしない。
 * 終了状態へ入るとき finishedAt を入れ、開き直すとき null に戻す。
 */
export function applyUploadTaskEvent(
  state: UploadTaskState,
  event: UploadTaskEvent,
  now: Date
): UploadTaskTransition {
  if (
    event.type === 'finalize_started' ||
    event.type === 'finalize_succeeded' ||
    event.type === 'finalize_failed'
  ) {
    return applyServerEvent(event, now);
  }
  const { status } = state;
  if (event.type === 'retried') {
    // completed には戻さない。abandoned の failed も開き直せる
    if (status !== 'failed') return IGNORED;
    return applied({
      status: 'queued',
      progress: 0,
      errorMessage: null,
      errorCode: null,
      finishedAt: null
    });
  }
  if (!CLIENT_OWNED.includes(status)) {
    return IGNORED;
  }
  switch (event.type) {
    case 'started':
    case 'resumed':
      return applied({ status: 'uploading' });
    case 'paused':
      return status === 'paused' ? IGNORED : applied({ status: 'paused' });
    case 'progress':
      return applied({ progress: Math.min(100, Math.max(0, Math.round(event.progress))) });
    case 'upload_failed':
      return fail(event.message ?? null, null, now);
    case 'already_imported':
      return applied({
        status: 'completed',
        progress: 100,
        errorMessage: event.message ?? null,
        errorCode: 'already_imported',
        finishedAt: now
      });
    case 'cancelled':
      return applied({ status: 'cancelled', finishedAt: now });
    case 'heartbeat':
      return applied({});
  }
}
