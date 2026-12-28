/**
 * 責務: `applyComicInfoWrite` の結果 1 件を、一括書き込みが数える・表示するための
 * 分類（キー・ラベル・理由）へ写す純関数。
 *
 * failed の日本語文言は `server/routes/contents/comicInfoWrite.ts` の `toHttpError` と
 * 揃える（同じ理由に別の言い回しを持たせない）。
 */
import type { ApplyComicInfoWriteResult } from './applyComicInfoWrite';

export type BulkOutcomeKey =
  | 'written'
  | 'skip:up-to-date'
  | 'skip:foreign'
  | 'skip:processing'
  | 'skip:gone'
  | 'failed';

export const BULK_OUTCOME_LABEL: Record<BulkOutcomeKey, string> = {
  written: '書き込み',
  'skip:up-to-date': '最新のまま',
  'skip:foreign': '他ツール製（スキップ）',
  'skip:processing': '処理中（スキップ）',
  'skip:gone': '見つからない（スキップ）',
  failed: '失敗'
};

export interface BulkOutcome {
  key: BulkOutcomeKey;
  label: string;
  /** failed の時だけ。toHttpError と同じ日本語 */
  reason?: string;
  /** reason === 'write-failed'（もしくは呼び出し元での例外）。連続失敗の中止判定に使う */
  isWriteFailure: boolean;
}

/** toHttpError（comicInfoWrite.ts）と同じ文言。write-failed は result.message を優先する */
const FAILURE_REASON: Record<
  'unsupported' | 'multi-file' | 'no-pages' | 'page-count-mismatch',
  string
> = {
  unsupported: 'この作品には ComicInfo.xml を書き込めません',
  'multi-file': '複数ファイルの作品には書き込めません',
  'no-pages': 'ページがありません',
  'page-count-mismatch': 'DB のページ数と実体の画像枚数が一致しません'
};

const DEFAULT_WRITE_FAILED_MESSAGE = 'ComicInfo.xml の書き込みに失敗しました';

export function classifyBulkOutcome(result: ApplyComicInfoWriteResult): BulkOutcome {
  if (result.ok) {
    switch (result.status) {
      case 'written':
        return { key: 'written', label: BULK_OUTCOME_LABEL.written, isWriteFailure: false };
      case 'skipped-up-to-date':
        return {
          key: 'skip:up-to-date',
          label: BULK_OUTCOME_LABEL['skip:up-to-date'],
          isWriteFailure: false
        };
      case 'skipped-foreign':
        return {
          key: 'skip:foreign',
          label: BULK_OUTCOME_LABEL['skip:foreign'],
          isWriteFailure: false
        };
    }
  }

  switch (result.reason) {
    // busy は「他の書き込みが進行中」。理由は文言に残さなくてよい
    case 'processing':
    case 'busy':
      return {
        key: 'skip:processing',
        label: BULK_OUTCOME_LABEL['skip:processing'],
        isWriteFailure: false
      };
    case 'not-found':
      return { key: 'skip:gone', label: BULK_OUTCOME_LABEL['skip:gone'], isWriteFailure: false };
    case 'write-failed':
      return {
        key: 'failed',
        label: BULK_OUTCOME_LABEL.failed,
        reason: result.message ?? DEFAULT_WRITE_FAILED_MESSAGE,
        isWriteFailure: true
      };
    default:
      return {
        key: 'failed',
        label: BULK_OUTCOME_LABEL.failed,
        reason: FAILURE_REASON[result.reason],
        isWriteFailure: false
      };
  }
}
