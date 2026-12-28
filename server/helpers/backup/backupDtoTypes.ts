/**
 * バックアップ（控え）と復元の API が返す型。**Prisma に依存させない。**
 *
 * フロント（`src/services/api/backupsApi.ts`）が `import type` で直接読む。境界を跨ぐ型を
 * 写すと片方だけ増やしても型検査を通り、実機で落ちる（`docs/lessons.md`）。Prisma の型が
 * 混ざるとフロントの tsc が生成コードまで辿るので、DTO はこのファイルに閉じる
 * （`helpers/inbox/applyDtoTypes.ts` と同じ分担）。
 */

/** `data/backups/` に残っている控え 1 件 */
export interface BackupFileInfo {
  /** `ta-backup-YYYYMMDD-hhmmss.db` */
  name: string;
  bytes: number;
  /** ISO 8601。ファイルの更新時刻（VACUUM INTO が書き終えた時刻） */
  createdAt: string;
}

/** 復元候補を開いて数えた中身 */
export interface BackupSummary {
  users: number;
  adminUsers: number;
  /** ゴミ箱の作品も含む */
  contents: number;
  sizeBytes: number;
  /** `PRAGMA journal_mode` の値（`wal` / `delete` 等） */
  journalMode: string;
}

/** 検査結果。`ok: false` でも HTTP は 200（画面が理由をそのまま見せる） */
export type BackupValidation =
  | { ok: true; summary: BackupSummary }
  | { ok: false; reason: string; details?: string[] };

/** 復元が終わった後に画面へ返すもの */
export interface RestoreResult {
  /** 復元の直前に取った現在 DB の控えのファイル名（`data/backups/` にある） */
  safetyBackup: string;
  /** 操作した本人のセッションを復元先へ作り直せたか。false なら再ログインが要る */
  sessionKept: boolean;
  summary: BackupSummary;
}
