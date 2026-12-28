import type { ProcessingInfo } from '../hooks/useProcessingStatus';
import type { UploadPhase } from '../../server/helpers/uploadTasks/busyContents';

export interface DetailUploadState {
  /** null = 止めない。それ以外はファイルを読む操作（読む・ダウンロード・ファイル / バリアントのタブ）を止める */
  phase: UploadPhase | null;
  /** 主ボタンに出す文言。止めないときは空 */
  label: string;
}

const NONE: DetailUploadState = { phase: null, label: '' };
const FINALIZING_LABEL = 'ファイルを更新中…';

/**
 * 作品詳細で「処理中」をどう見せるかを決める。
 *
 * - 手元のキューにジョブがあればそれを正とする（進捗が動き、取得した時点の詳細より新しい）
 * - 無ければサーバーが詳細に載せた uploadState を使う（ほかの端末・ほかの人の画面）。% は分からない
 * - 再選択待ち（awaiting_resume）は「無い」と同じに扱う。このタブは転送しておらず進捗も古い。
 *   同じブラウザの別タブで転送中のジョブも、localStorage から復元されるとこの状態になる
 */
export function resolveDetailUploadState(
  local: ProcessingInfo | null,
  server: UploadPhase | null
): DetailUploadState {
  if (local && local.status !== 'awaiting_resume') {
    if (!local.blocksAccess) return NONE;
    if (local.status === 'finalizing') return { phase: 'finalizing', label: FINALIZING_LABEL };
    return { phase: 'uploading', label: `アップロード中 ${local.progress}%` };
  }
  if (server === 'finalizing') return { phase: 'finalizing', label: FINALIZING_LABEL };
  if (server === 'uploading') return { phase: 'uploading', label: 'アップロード中' };
  return NONE;
}
