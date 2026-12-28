/**
 * 責務: 再読み込み（引っ張って更新など）を止めるべき状態の登録簿。未保存の入力・アップロード中を
 *       「止める理由」として登録し、再読み込みの直前に問い合わせる。
 * 利用元: useUnsavedChangesGuard / UploadQueueProvider（登録）/ AppLayout（問い合わせ）
 * 依存: なし
 * 注意:
 *   - iOS Safari / ホーム画面 PWA は beforeunload の確認を出さないので、location.reload の前に
 *     ここを見る。
 *   - 'unsaved' と 'uploading' が同時に当たる時は 'unsaved' を優先する。
 *   - isBlocking は問い合わせのたびに呼ぶ（状態は持たず、最新値を返す関数を登録する）。
 */

export type ReloadBlockReason = 'unsaved' | 'uploading';

interface Blocker {
  reason: ReloadBlockReason;
  isBlocking: () => boolean;
}

const blockers = new Set<Blocker>();

/** 止める理由を登録する。戻り値で登録を外す */
export function registerReloadBlocker(
  reason: ReloadBlockReason,
  isBlocking: () => boolean
): () => void {
  const blocker: Blocker = { reason, isBlocking };
  blockers.add(blocker);
  return () => {
    blockers.delete(blocker);
  };
}

/** いま再読み込みを止めている理由。無ければ null */
export function getReloadBlockReason(): ReloadBlockReason | null {
  let found: ReloadBlockReason | null = null;
  for (const b of blockers) {
    if (!b.isBlocking()) continue;
    if (b.reason === 'unsaved') return 'unsaved';
    found = b.reason;
  }
  return found;
}

export function reloadBlockMessage(reason: ReloadBlockReason): string {
  return reason === 'unsaved'
    ? '保存していない入力があるため更新しません'
    : 'アップロード中のため更新しません';
}

export function getReloadBlockMessage(): string | null {
  const reason = getReloadBlockReason();
  return reason ? reloadBlockMessage(reason) : null;
}

export function resetReloadGuardForTest(): void {
  blockers.clear();
}
