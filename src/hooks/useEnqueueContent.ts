/**
 * 責務: 一覧カード（Content）/ 詳細ページ（ContentDetail）から再生キューへの追加操作を提供する。
 * 利用元: ContentCardContextMenuContent / DetailHero
 * 依存: AudioQueueContext（nullable 消費）/ audioQueue 純関数
 * 注意: メニュー部品はカードと同時にマウントされるため、Provider 外（テスト等）でも
 *       throw しないよう useAudioQueue ではなく useContext を直接使う。
 *       Provider 不在時は canEnqueue が false になり追加は no-op。
 */
import { useCallback, useContext } from 'react';
import { AudioQueueContext } from '../contexts/PersistentAudioContext';
import { queueItemsFromCard, queueItemsFromDetail, queueTrackFromCard } from '../utils/audioQueue';
import { resolveActiveItem } from '../utils/cardActiveItem';
import { isPlayableContentType } from '../utils/contentTypeGroups';
import type { Content, ContentDetail } from '../types/ui';

export function useEnqueueContent() {
  const ctx = useContext(AudioQueueContext);
  const enqueue = ctx?.enqueueContent;

  const enqueueFromContent = useCallback(
    (product: Content) => {
      if (!enqueue) return;
      enqueue(queueItemsFromCard(resolveActiveItem(product, 0), product.updatedAt));
    },
    [enqueue]
  );

  const enqueueTrackFromContent = useCallback(
    (product: Content, fileIndex: number) => {
      if (!enqueue) return;
      enqueue(queueTrackFromCard(resolveActiveItem(product, 0), fileIndex, product.updatedAt));
    },
    [enqueue]
  );

  const enqueueFromDetail = useCallback(
    (detail: ContentDetail) => {
      if (!enqueue) return;
      enqueue(queueItemsFromDetail(detail));
    },
    [enqueue]
  );

  // 装置の振り分けは playQueueDispatch が kind で決める。画像・文章には装置が無い
  const canEnqueue = useCallback(
    (contentTypeId: string | undefined, fileCount: number) =>
      enqueue != null && isPlayableContentType(contentTypeId) && fileCount > 0,
    [enqueue]
  );

  return { enqueueFromContent, enqueueTrackFromContent, enqueueFromDetail, canEnqueue };
}
