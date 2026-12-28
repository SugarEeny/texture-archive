/**
 * 責務: コンテンツ削除（ゴミ箱移動 / 完全削除）を、一覧以外の常駐機能へ通知する軽量バス。
 * 利用元: useDeleteContent / TrashPage / useDuplicateCompare（通知）/
 *         useAudioQueueOps・useVideoSessionLifetime・UploadQueueProvider（購読）
 * 注意: useContentsCache の listeners と同じく「呼び出し側が成功後に通知する」規約。
 *       これが無いと、削除済み作品がミニプレイヤーの再生キューに残り続け、
 *       バッファ済みトラックが最後まで鳴る / 存在しないファイルを参照し続ける。
 */
export interface ContentDeletion {
  /** true = 作品の行が消えた（完全削除・重複整理の統合）/ false = ゴミ箱へ移った・実体だけ寄せた */
  permanent: boolean;
}

type Listener = (contentIds: number[], deletion: ContentDeletion) => void;

const listeners = new Set<Listener>();

export function notifyContentsDeleted(contentIds: number[], deletion: ContentDeletion): void {
  if (contentIds.length === 0) return;
  listeners.forEach((l) => l(contentIds, deletion));
}

export function subscribeContentsDeleted(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
