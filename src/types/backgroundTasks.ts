// ============================================
// Background Task Types
// ============================================
// バックグラウンドで走る長い処理（指紋の全件走査など）の進捗。
//
// **サーバ定義をそのまま使う。手で写さない。** 写すと片方だけ増やしても
// 両側の型検査が通ってしまい、実機だけが落ちる（finalize の StepCode で
// 実際に踏んだ → docs/lessons.md）。型だけの import なのでバンドルに入らない。
import type {
  TaskFailure,
  TaskSnapshot,
  TaskStatus,
  TaskStep
} from '../../server/helpers/backgroundTasks/taskTypes';
import type { BulkWriteMode } from '../../server/helpers/comicInfo/bulkWriteTargets';
import type { DiffGroupScanCounts } from '../../server/helpers/diffGroups/diffGroupTargets';

export type { TaskFailure, TaskSnapshot, TaskStatus, TaskStep };

/** 指紋の未計算件数（GET /api/duplicates/fingerprint-status） */
export interface FingerprintStatus {
  pending: { image: number; video: number; audio: number };
  pendingTotal: number;
  /** false なら音声の指紋は計算できない（chromaprint 未導入） */
  fpcalcAvailable: boolean;
}

/** 指紋走査タスクの種類キー。サーバの FINGERPRINT_BACKFILL_TASK_ID と対 */
export const FINGERPRINT_BACKFILL_TASK_ID = 'fingerprint-backfill';

/** ComicInfo 一括書き込みのモード。サーバの選別（bulkWriteTargets）と同じ型を使う（写さない） */
export type ComicInfoBulkWriteMode = BulkWriteMode;

/** ComicInfo 一括書き込みの対象件数（GET /api/comic-info/bulk-write） */
export interface ComicInfoBulkStatus {
  /** 対象になりうる cbz の数（manga / cg・単一ファイル・非 PDF） */
  total: number;
  /** まだ書き込んでいない数 */
  pendingTotal: number;
  alreadyWrittenTotal: number;
  /** 走る順（新しい順）の先頭数件の題名 */
  sampleTitles: string[];
}

/** ComicInfo 一括書き込みの開始パラメータ（POST /api/comic-info/bulk-write） */
export interface ComicInfoBulkWriteInput {
  mode: ComicInfoBulkWriteMode;
  /** 他のツールが作った ComicInfo.xml も置き換える（既定 false） */
  overwriteForeign: boolean;
  /** 先頭 N 件だけ試す。省略で全件 */
  limit?: number;
}

/** 一括書き込みタスクの種類キー。サーバの COMIC_INFO_BULK_WRITE_TASK_ID と対 */
export const COMIC_INFO_BULK_WRITE_TASK_ID = 'comic-info-bulk-write';

/** 差分グループ走査タスクの種類キー。サーバの DIFF_GROUP_SCAN_TASK_ID と対 */
export const DIFF_GROUP_SCAN_TASK_ID = 'diff-group-scan';

/**
 * 差分グループの走査状況（GET /api/diff-groups/status）。
 * サーバの `DiffGroupScanCounts`（`diffGroupTargets.ts`）と同じ型を使う（写さない）。
 */
export type DiffGroupScanStatus = DiffGroupScanCounts;

/**
 * 差分グループ走査の開始パラメータ（POST /api/diff-groups/backfill）。
 * PUT / recompute 同様、走査 API はまだサーバのスキーマが無いため手書き。
 * TODO(server): 走査 API のスキーマが届いたら type-only 再 export に差し替える
 */
export interface DiffGroupScanInput {
  /** 人が手直し済み（edited）の家族も対象に含める（既定 false） */
  includeEdited?: boolean;
  /** 先頭 N 件だけ試す。省略で全件 */
  limit?: number;
}
