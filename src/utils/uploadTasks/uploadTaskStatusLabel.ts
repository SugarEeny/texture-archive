import type { UploadStatus } from '../../contexts/uploadQueueJobs';
import type { UploadTaskStatus } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import type { FinalizeProgress, StepCode } from '../uploadJobLabel';

/** サーバーの記録の状態名。Record なので状態が増えるとキー抜けを型が教える */
export const UPLOAD_TASK_STATUS_LABEL: Record<UploadTaskStatus, string> = {
  queued: '待機中',
  uploading: '送信中',
  paused: '一時停止',
  finalizing: '仕上げ中',
  completed: '完了',
  failed: '失敗',
  cancelled: '取り消し'
};

/** このブラウザのキューのジョブの状態名 */
export const UPLOAD_JOB_STATUS_LABEL: Record<UploadStatus, string> = {
  pending: '待機中',
  uploading: '送信中',
  paused: '一時停止',
  finalizing: '仕上げ中',
  awaiting_resume: '再選択待ち',
  failed: '失敗'
};

/** finalize の工程名（StepCode はサーバー定義。増えたら型エラーで気付く） */
export const FINALIZE_STEP_LABEL: Record<StepCode, string> = {
  saving: 'ファイルを保存中',
  archiving: 'アーカイブ化中',
  hashing: 'ハッシュを計算中',
  pdf_saving: 'PDF を保存中',
  pdf_analyzing: 'ページを解析中',
  thumbnail: 'サムネイルを生成中',
  rebuilding: 'ページを再構築中',
  fingerprinting: '指紋を計算中',
  diff_grouping: '差分を判定中',
  finalizing: '仕上げ中'
};

/** 「ハッシュを計算中 120/340」。知らない工程でも落とさない */
export function formatFinalizeStep(fp: FinalizeProgress): string {
  const label = (FINALIZE_STEP_LABEL as Partial<Record<string, string>>)[fp.step] ?? '処理中';
  return fp.done != null && fp.total != null ? `${label} ${fp.done}/${fp.total}` : label;
}
