/**
 * 責務: 文章ビューアーの進捗保存。anchorOffset（グローバル文字オフセット）を
 *       1 秒デバウンスで PUT し、初回モデルロード時に総文字数を write-once 送信する
 *       （サーバーが ContentFile.length に反映し一覧カードの進捗%が動く）。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody）
 * 依存: useViewerProgress（デバウンス保存の既存実装を流用）/ api.putProgress / invalidateCache
 * 注意: isFinished は最終ページ到達時のみ true を送る（false での明示上書きはしない）。
 *       totalLength 送信は sentRef で1回に制限（レンダー間で再送しない）。
 *       write-once 登録は length を null→値 に変える＝一覧カードの進捗%が null→数値に変わる
 *       唯一の契機。位置 PUT が一度も発火しないセッション（開いてすぐ閉じた等）でもバーが
 *       出るよう、登録成功時に invalidateCache() で一覧キャッシュを stale 化する。
 */
import { useEffect, useRef } from 'react';
import { api } from '../../../services/api';
import { useViewerProgress } from '../useViewerProgress';
import { invalidateCache } from '../../useContentsCache';
import { isProgressWriteSuppressed } from '../../../utils/bookmarkListProgressSuppression';

export function useDocumentProgress(
  contentId: number,
  anchorOffset: number,
  totalLength: number | null,
  atEnd: boolean
): void {
  useViewerProgress(contentId, anchorOffset, atEnd ? true : undefined);

  const sentRef = useRef(false);
  useEffect(() => {
    if (sentRef.current || !totalLength || totalLength <= 0) return;
    // 連続再生で位置を残さない設定のときは、位置を添える登録も送らない（sentRef は立てない）
    if (isProgressWriteSuppressed()) return;
    sentRef.current = true;
    api
      .putProgress(contentId, anchorOffset, undefined, totalLength)
      .then(() => invalidateCache())
      .catch(() => {});
    // anchorOffset は送信時点の現在位置として添えるだけなので依存に含めない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentId, totalLength]);
}
