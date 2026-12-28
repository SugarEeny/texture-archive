import { memo } from 'react';
import { QueuePanel, type QueuePanelProps } from '../../queue/QueuePanel';
import { SaveQueueButton } from '../../playlist/SaveQueueButton';

/**
 * 音楽ビューアーのキューパネル。**共通部品 QueuePanel の薄いラッパ**。
 *
 * 実体を components/queue へ出したのは、動画ビューアーのキュータブと
 * プレイリストページでも同じ列を使うため。ここに残しているのは
 * 既存の testid（'audio-queue-row'）を固定するためだけ。
 */
// 毎レンダーで作り直すと QueuePanel の memo が効かないのでモジュール定数にする
const SAVE_QUEUE_BUTTON = <SaveQueueButton />;

export const AudioQueuePanel = memo(function AudioQueuePanel(
  props: Omit<QueuePanelProps, 'rowTestId' | 'headerExtra'>
) {
  return <QueuePanel {...props} rowTestId='audio-queue-row' headerExtra={SAVE_QUEUE_BUTTON} />;
});
