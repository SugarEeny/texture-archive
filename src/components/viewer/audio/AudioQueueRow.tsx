import { QueueRow, type QueueRowProps } from '../../queue/QueueRow';

/**
 * 音楽ビューアーのキュー行。**共通部品 QueueRow の薄いラッパ**。
 *
 * 実体を components/queue へ出したのは、動画ビューアーのキュータブと
 * プレイリストページでも同じ行を使うため。ここに残しているのは
 * 既存の testid（'audio-queue-row'）を固定するためだけ。
 */
export function AudioQueueRow(props: Omit<QueueRowProps, 'testId'>) {
  return <QueueRow {...props} testId='audio-queue-row' />;
}
