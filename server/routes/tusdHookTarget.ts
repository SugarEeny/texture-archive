import * as path from 'path';
import { TUSD_UPLOAD_DIR_NAME } from '../helpers/tusInfo';

/**
 * tusd（v2）の HTTP フック payload の型と、post-finish payload を「採録の実体ファイル
 * （inbox）」か「作品の staging」かへ振り分ける純粋関数群。post-finish で送られる形を
 * 最小限に型定義する。MetaData は Go の map[string]string 由来で先頭大文字
 * （`@tus/file-store` の `metadata` とは別物）。
 */
export interface TusdUploadInfo {
  ID?: string;
  MetaData?: Record<string, string> | null;
}
export interface TusdHookPayload {
  Type?: string;
  Event?: { Upload?: TusdUploadInfo | null } | null;
}

export interface StagingMovePlan {
  srcPath: string;
  infoPath: string;
  destPath: string;
  stagingDir: string;
  filename: string;
}

/** tusd の Upload ID の想定形（`server/routes/inbox/uploads.ts` の UPLOAD_ID_PATTERN と同じ） */
const UPLOAD_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function isValidUploadId(id: unknown): id is string {
  return typeof id === 'string' && UPLOAD_ID_PATTERN.test(id);
}

/** `^\d+$` の10進整数のみ受け付ける（符号・小数・パストラバーサル文字を拒否） */
function parseDecimalInt(value: string | undefined): number | null {
  if (value === undefined || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * post-finish payload と dataDir から、完了ファイルを staging へ移す計画を作る純粋関数。
 * ソースパスは tusd の `Storage.Path`（コンテナローカルなパスになり得る）を信用せず、
 * Node 自身の dataDir + `.tusd_uploads/<ID>` から再構築する（dev=ホスト/prod=コンテナで表現が異なるため）。
 *
 * `ID` / `contentId` / `slotIndex` はいずれもパスの構成要素になるので、ここで形式を確かめる
 * （`ID` は英数字と `_` `-` のみ、`contentId` / `slotIndex` は10進整数のみ）。
 * 満たさなければ null — 呼び出し側は「移動できるものが無い」として扱う。
 */
export function resolveTusdStagingMove(
  payload: TusdHookPayload,
  dataDir: string
): StagingMovePlan | null {
  const upload = payload?.Event?.Upload;
  const id = upload?.ID;
  const meta = upload?.MetaData ?? {};
  const contentId = meta.contentId;
  if (!isValidUploadId(id) || contentId === undefined || !/^\d+$/.test(contentId)) return null;

  const slotIndexRaw = meta.slotIndex ?? '0';
  if (!/^\d+$/.test(slotIndexRaw)) return null;

  const filename = path.basename(meta.filename ?? id);
  const tusdUploadDir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  const stagingDir = path.join(dataDir, '.staging', contentId, `slot_${slotIndexRaw}`);
  return {
    srcPath: path.join(tusdUploadDir, id),
    infoPath: path.join(tusdUploadDir, `${id}.info`),
    destPath: path.join(stagingDir, filename),
    stagingDir,
    filename
  };
}

/** 採録の実体ファイルとして束へ組み込む対象 */
export interface InboxUploadTarget {
  kind: 'inbox';
  uploadId: string;
  setId: number;
  index: number;
}

/** 作品側の staging へ移す対象 */
export interface StagingUploadTarget {
  kind: 'staging';
  plan: StagingMovePlan;
}

/**
 * `inboxSetId` は付いているが値が不正（10進整数でない・setId が正でない）。
 * 宛先が定まらないので staging へは絶対に落とさず、実体だけ後始末する
 */
export interface InvalidInboxUploadTarget {
  kind: 'invalid-inbox';
  uploadId: string;
}

export type TusdHookTarget =
  | InboxUploadTarget
  | StagingUploadTarget
  | InvalidInboxUploadTarget
  | null;

/**
 * post-finish payload を「採録の実体ファイル（inbox）」か「作品の staging」かへ振り分ける純粋関数。
 *
 * **`MetaData.inboxSetId` があれば必ず inbox 側**（`contentId` が同時に付いていても staging へは
 * 行かない）。`inboxSetId` / `inboxIndex` を検証済みの形にするのはサーバー自身
 * （`routes/inbox/uploads.ts` が Upload-Metadata を作り直す）ので、通常は必ず妥当な値のはずだが、
 * tusd を直接叩かれた場合等に備えて防御的に検証する。
 */
export function resolveTusdHookTarget(payload: TusdHookPayload, dataDir: string): TusdHookTarget {
  const upload = payload?.Event?.Upload;
  const meta = upload?.MetaData ?? {};
  const id = upload?.ID;

  if (meta.inboxSetId !== undefined) {
    // ID 自体が信用できなければ、束を触らず「何もしない」（下の null と同じ扱い）に倒す
    if (!isValidUploadId(id)) return null;

    const setId = parseDecimalInt(meta.inboxSetId);
    const index = parseDecimalInt(meta.inboxIndex);
    if (setId === null || setId <= 0 || index === null) {
      return { kind: 'invalid-inbox', uploadId: id };
    }
    return { kind: 'inbox', uploadId: id, setId, index };
  }

  const plan = resolveTusdStagingMove(payload, dataDir);
  return plan ? { kind: 'staging', plan } : null;
}
