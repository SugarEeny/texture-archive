import type { BookmarkCarryResult } from '../bookmarkCarry/bookmarkCarryTypes';

/**
 * アップロードタスク（作品の追加・編集のアップロード履歴）の共通の型と定数。
 *
 * **フロントはこのファイルを `import type` で参照する**。手で写すと、片方だけ
 * 増やしても両側の型検査が通ってしまい実機だけが落ちる（docs/lessons.md）。
 * このファイルに Node 固有の import を足さないこと。
 */

export const UPLOAD_TASK_STATUSES = [
  'queued',
  'uploading',
  'paused',
  'finalizing',
  'completed',
  'failed',
  'cancelled'
] as const;
export type UploadTaskStatus = (typeof UPLOAD_TASK_STATUSES)[number];

/** 終わった状態。finishedAt が入る */
export const UPLOAD_TASK_TERMINAL_STATUSES = ['completed', 'failed', 'cancelled'] as const;
export type UploadTaskTerminalStatus = (typeof UPLOAD_TASK_TERMINAL_STATUSES)[number];

export function isTerminalUploadTaskStatus(status: string): boolean {
  return (UPLOAD_TASK_TERMINAL_STATUSES as readonly string[]).includes(status);
}

export const UPLOAD_TASK_MODES = ['create', 'edit'] as const;
export type UploadTaskMode = (typeof UPLOAD_TASK_MODES)[number];

/** 失敗・完了の種類。null は通常 */
export const UPLOAD_TASK_ERROR_CODES = [
  'abandoned',
  'server_restarted',
  'already_imported'
] as const;
export type UploadTaskErrorCode = (typeof UPLOAD_TASK_ERROR_CODES)[number];

/** ブラウザが閉じられて heartbeat が途絶えたとみなす時間 */
export const UPLOAD_TASK_ABANDON_MS = 24 * 60 * 60 * 1000;
export const ABANDONED_MESSAGE = 'ブラウザが閉じられたため終わりませんでした';
export const SERVER_RESTARTED_MESSAGE = 'サーバーが再起動したため終わりませんでした';

export const UPLOAD_TASK_SLOT_FILES_LIMIT = 200;

export interface UploadTaskFile {
  name: string;
  size: number;
}

export interface UploadTaskSlot {
  type: 'main' | 'variant';
  label: string | null;
  /** 先頭から最大 200 件。超えた分は omittedCount に数だけ残す */
  files: UploadTaskFile[];
  omittedCount: number;
  /** 採録の作品ファイルの束を使ったスロット */
  collected?: { kind: string; fileCount: number; totalBytes: number };
}

// --- イベント -------------------------------------------------------------

/** ブラウザ（クライアント）が申告するイベント */
export type UploadTaskClientEvent =
  | { type: 'started' }
  | { type: 'paused' }
  | { type: 'resumed' }
  | { type: 'progress'; progress: number }
  | { type: 'upload_failed'; message?: string }
  | { type: 'already_imported'; message?: string }
  | { type: 'retried' }
  | { type: 'cancelled' }
  | { type: 'heartbeat' };

/** サーバーが確定させるイベント（finalize ルートが発行する） */
export type UploadTaskServerEvent =
  | { type: 'finalize_started' }
  | { type: 'finalize_succeeded'; bookmarkResult?: BookmarkCarryResult }
  | { type: 'finalize_failed'; message: string; errorCode?: UploadTaskErrorCode };

export type UploadTaskEvent = UploadTaskClientEvent | UploadTaskServerEvent;

// --- 一覧 -----------------------------------------------------------------

export type UploadTaskScope = 'active' | 'history';
export type UploadTaskResult = 'all' | 'completed' | 'failed' | 'cancelled';

export interface UploadTaskDto {
  id: string;
  userId: string | null;
  username: string;
  contentId: number | null;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string | null;
  mode: UploadTaskMode;
  status: UploadTaskStatus;
  progress: number;
  errorMessage: string | null;
  errorCode: UploadTaskErrorCode | null;
  fileCount: number;
  totalBytes: number;
  slots: UploadTaskSlot[];
  /** 上げ直しで付け替えたブックマークの結果。付け替えが無かった / 読めなければ null */
  bookmarkResult: BookmarkCarryResult | null;
  startedAt: string;
  heartbeatAt: string;
  finishedAt: string | null;
}

export interface UploadTaskCounts {
  all: number;
  completed: number;
  failed: number;
  cancelled: number;
}

export interface UploadTaskListResponse {
  tasks: UploadTaskDto[];
  /** 履歴の次ページ。無ければ null（進行中の一覧では常に null） */
  nextCursor: string | null;
  /** 履歴の結果別件数（result の絞り込みは反映しない） */
  counts: UploadTaskCounts;
  /** 絞り込み後の件数 */
  total: number;
}
