import { useCallback, useContext } from 'react';
import { AudioQueueContext } from '../contexts/PersistentAudioContext';
import { queueRowId, type AudioQueueItem } from '../utils/audioQueue';

/**
 * プレイリスト／一覧から再生キューを操作する。
 *
 * **Provider 外でも throw しない**（useAudioQueue ではなく useContext を直接使う）。
 * プレイリストページやカードは Provider を包まないテストでも描画されるため
 * — useEnqueueContent と同じ理由・同じ形。
 */
export function usePlayQueueActions() {
  const ctx = useContext(AudioQueueContext);
  const playQueue = ctx?.playQueue;
  const enqueueContent = ctx?.enqueueContent;

  /** キューを置き換えて指定位置から再生する */
  const play = useCallback(
    (items: AudioQueueItem[], startIndex = 0) => {
      playQueue?.(items, startIndex);
    },
    [playQueue]
  );

  /** 末尾へ足す。再生中のものは止めない */
  const enqueue = useCallback(
    (items: AudioQueueItem[]) => {
      enqueueContent?.(items);
    },
    [enqueueContent]
  );

  return {
    play,
    enqueue,
    canPlay: playQueue != null,
    /** いま鳴っている項目のキー。行のハイライト判定に使う（鳴っていなければ null） */
    currentKey: ctx?.currentItem ? queueRowId(ctx.currentItem) : null
  };
}
