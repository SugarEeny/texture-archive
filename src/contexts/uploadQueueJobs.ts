import { safeRandomUUID } from '../utils/uuid';
import type { FileSlot } from '../utils/fileUtils';
import type { FinalizeProgress } from '../utils/uploadJobLabel';

export type UploadStatus =
  'pending' | 'uploading' | 'paused' | 'finalizing' | 'awaiting_resume' | 'failed';

/** finalize slot_0.keep マニフェスト: 残すページの一覧 */
export type KeepEntry = { fileIndex: number; entryName: string | null };

export interface UploadJob {
  id: string;
  contentId: number;
  contentTitle: string;
  fileSlots: FileSlot[];
  contentTypeId: string | null;
  mode: 'create' | 'edit';
  status: UploadStatus;
  progress: number;
  error: string | null;
  createdAt: Date;
  /** 削除後のページ再構築用 keep マニフェスト（slot_0 専用） */
  slot0Keep?: KeepEntry[] | null;
  /** finalize 中の工程進捗（揮発: リロード後はクリアされる） */
  finalizeProgress?: FinalizeProgress | null;
}

export interface EnqueueParams {
  contentId: number;
  contentTitle: string;
  fileSlots: FileSlot[];
  contentTypeId: string | null;
  mode?: 'create' | 'edit';
  /** 削除後のページ再構築用 keep マニフェスト（slot_0 専用） */
  slot0Keep?: KeepEntry[] | null;
}

// ---- ジョブ生成 / finalize ペイロード ----

export function createJob(params: EnqueueParams): UploadJob {
  return {
    id: safeRandomUUID(),
    contentId: params.contentId,
    contentTitle: params.contentTitle,
    fileSlots: params.fileSlots,
    contentTypeId: params.contentTypeId,
    mode: params.mode ?? 'create',
    status: 'pending',
    progress: 0,
    error: null,
    createdAt: new Date(),
    slot0Keep: params.slot0Keep ?? null
  };
}

/**
 * finalize API へ渡す slots ペイロードを組み立てる。
 * keep / existingContentId のキーは「値がある場合のみ付与」する（サーバ側が
 * キーの有無で経路分岐するため、null で送らないこと）。
 */
/** Uppy の addFile に渡す 1 件分（必要なフィールドだけ） */
export interface TusFileInput {
  name: string;
  type: string;
  data: File;
  meta: { contentId: string; slotIndex: string; filename: string; relativePath: string };
}

/**
 * ジョブのファイルを Uppy へ渡す形にする。tusd のフックは meta の contentId / slotIndex で
 * `.staging/<作品>/slot_<n>/` へ振り分ける。
 *
 * relativePath は**再開の指紋を作品ごとに分けるため**に載せる。Uppy は file.id を指紋にし、id は
 * 名前・種類・大きさ・更新日時と meta.relativePath から作る。作品が入らないと、失敗した前の作品宛ての
 * アップロードを別の作品で再開し、ファイルが前の作品へ届く。同じ作品なら id は変わらないので、
 * 再読み込み後の再開は効く。
 */
export function buildTusFiles(job: UploadJob): TusFileInput[] {
  return job.fileSlots.flatMap((slot, idx) =>
    slot.files.map((file) => ({
      name: file.name,
      type: file.type,
      data: file,
      meta: {
        contentId: String(job.contentId),
        slotIndex: String(idx),
        filename: file.name,
        relativePath: `${job.contentId}/${idx}/${file.webkitRelativePath || file.name}`
      }
    }))
  );
}

export function buildSlotsPayload(job: UploadJob) {
  return job.fileSlots.map((s, si) => ({
    // 記事の本文の保存前の参照（ta:pending/<slotKey>/…）をサーバーが引く鍵。リトライでも id は変わらない
    slotKey: s.id,
    // 名前未設定は送らない。サーバが null で保存し、表示は自動採番に任せる
    // （docs/design_system.md §8.1）
    label: s.label || null,
    contentTypeId: s.contentTypeId,
    maturityRatingId: s.maturityRatingId,
    score: s.score,
    creators: s.creators,
    tags: s.tags,
    // slot_0 の keep マニフェスト（メインスロットのページ削除）
    ...(si === 0 && job.slot0Keep != null ? { keep: job.slot0Keep } : {}),
    // 既存バリアントの in-place リビルド用フィールド
    ...(s.existingContentId != null ? { existingContentId: s.existingContentId } : {}),
    // per-slot keep マニフェスト（既存バリアントのページ削除 / APPEND）
    ...(si > 0 && s.keep != null ? { keep: s.keep } : {})
  }));
}

// ---- 状態遷移（すべて純粋関数。spread 順を変えないこと） ----

/** Uppy の progress イベント: uploading 中のジョブのみ更新 */
/** 送信中・取り込み処理中のジョブがあるか（離脱の確認と引っ張って更新の停止で使う） */
export function hasActiveTransfer(jobs: UploadJob[]): boolean {
  return jobs.some((j) => j.status === 'uploading' || j.status === 'finalizing');
}

export function applyUppyProgress(jobs: UploadJob[], progress: number): UploadJob[] {
  return jobs.map((j) => (j.status === 'uploading' ? { ...j, progress } : j));
}

export function markUploading(jobs: UploadJob[], jobId: string): UploadJob[] {
  return jobs.map((j) => (j.id === jobId ? { ...j, status: 'uploading', progress: 0 } : j));
}

export function markFinalizing(jobs: UploadJob[], jobId: string): UploadJob[] {
  return jobs.map((j) => (j.id === jobId ? { ...j, status: 'finalizing', progress: 100 } : j));
}

export function markFailed(jobs: UploadJob[], jobId: string, err: unknown): UploadJob[] {
  return jobs.map((j) =>
    j.id === jobId
      ? { ...j, status: 'failed', error: err instanceof Error ? err.message : String(err) }
      : j
  );
}

/** finalize ストリームの progress イベント反映。hashing のみ確定バー用に progress も更新 */
export function applyFinalizeProgress(
  jobs: UploadJob[],
  jobId: string,
  fp: FinalizeProgress
): UploadJob[] {
  return jobs.map((j) => {
    if (j.id !== jobId) return j;
    const progress =
      fp.step === 'hashing' && fp.done != null && fp.total != null
        ? Math.round((fp.done / fp.total) * 100)
        : j.progress;
    return { ...j, finalizeProgress: fp, progress };
  });
}

/** リロード後にユーザがファイルを再選択したときの再アタッチ */
export function attachFiles(jobs: UploadJob[], jobId: string, fileSlots: FileSlot[]): UploadJob[] {
  return jobs.map((j) =>
    j.id === jobId ? { ...j, fileSlots, status: 'pending', error: null, progress: 0 } : j
  );
}

export function retryFailed(jobs: UploadJob[], jobId: string): UploadJob[] {
  return jobs.map((j) =>
    j.id === jobId && j.status === 'failed'
      ? { ...j, status: 'pending', error: null, progress: 0 }
      : j
  );
}

export function pauseUploading(jobs: UploadJob[], jobId: string): UploadJob[] {
  return jobs.map((j) =>
    j.id === jobId && j.status === 'uploading' ? { ...j, status: 'paused' } : j
  );
}

export function resumePaused(jobs: UploadJob[], jobId: string): UploadJob[] {
  return jobs.map((j) =>
    j.id === jobId && j.status === 'paused' ? { ...j, status: 'uploading' } : j
  );
}

export function removeJob(jobs: UploadJob[], jobId: string): UploadJob[] {
  return jobs.filter((j) => j.id !== jobId);
}

// 止まっていて staging が残っているかもしれない状態。動いているジョブは取り消しで止める
const DROP_ON_DELETE_STATUSES: UploadStatus[] = ['failed', 'awaiting_resume'];

/**
 * 完全削除した作品の、止まっているジョブをキューから外す。
 * abortContentIds は staging を片付ける（abort-upload を呼ぶ）作品 id
 */
export function dropDeletedContentJobs(
  jobs: UploadJob[],
  contentIds: number[]
): { jobs: UploadJob[]; abortContentIds: number[] } {
  const isDropped = (j: UploadJob) =>
    contentIds.includes(j.contentId) && DROP_ON_DELETE_STATUSES.includes(j.status);
  const dropped = jobs.filter(isDropped);
  if (dropped.length === 0) return { jobs, abortContentIds: [] };
  return {
    jobs: jobs.filter((j) => !isDropped(j)),
    abortContentIds: [...new Set(dropped.map((j) => j.contentId))]
  };
}

// ---- stall watchdog ----

/**
 * バイト進捗が来ない状態がこの時間続いたら stall とみなす。
 * Safari の keep-alive 再利用に起因すると見られるハングがほぼ毎チャンク発生するため、
 * 短めに設定して待ち時間を抑える（進捗が少しでもあれば判定はリセットされるので、
 * 正常に転送中のチャンクを誤って中断する心配はない）
 */
export const STALL_THRESHOLD_MS = 6_000;

/** stall 検知による自動 pause/resume キックの最大回数（超過時は failed にする） */
export const MAX_STALL_KICKS = 8;

export function isUploadStalled(
  lastProgressAt: number,
  now: number,
  thresholdMs: number = STALL_THRESHOLD_MS
): boolean {
  return now - lastProgressAt >= thresholdMs;
}
