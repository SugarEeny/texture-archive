import { useContext } from 'react';
import { AudioQueueContext } from '../../../contexts/PersistentAudioContext';
import { QueuePanel } from '../../queue/QueuePanel';
import { isMixedQueue } from '../../../utils/audioQueue';

/**
 * 動画ビューアーのギャラリーモーダルに出す再生キュー。**共通部品 QueuePanel の薄いラッパ**。
 *
 * Provider 外でも throw しない（useAudioQueue ではなく useContext を直接使う） —
 * ビューアーの部品は Provider を包まないテストでも描画される。
 */
export function VideoQueueListBody() {
  const ctx = useContext(AudioQueueContext);
  if (!ctx) return null;

  return (
    <QueuePanel
      queue={ctx.queue}
      currentIndex={ctx.currentIndex}
      isMixed={isMixedQueue(ctx.queue)}
      onPlayAt={ctx.playAt}
      onRemove={ctx.removeAt}
      onReorder={ctx.reorder}
      onClear={ctx.clearQueue}
      rowTestId='video-queue-row'
    />
  );
}
