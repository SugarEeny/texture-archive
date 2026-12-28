import { useEffect, useSyncExternalStore } from 'react';
import {
  ensureInboxCountsLoaded,
  getInboxCountsSnapshot,
  refreshInboxCounts,
  revalidateInboxCounts,
  subscribeInboxCounts
} from '../../utils/inboxCountsStore';

/**
 * 取り込みの種類ごとの「まだ片付いていない件数」（ページ用）。**補助情報**なので、
 * 失敗しても黙って前の値（無ければ null）を保つ。マウントで取り直し、`reload` で必ず取り直す。
 * 件数はモジュールストアで共有する（サイドバー・ヘッダーと 1 系統）。0 は 0 のまま返す。
 */
export function useInboxCounts() {
  const counts = useSyncExternalStore(subscribeInboxCounts, getInboxCountsSnapshot);
  useEffect(() => {
    void revalidateInboxCounts();
  }, []);
  return { counts, reload: refreshInboxCounts };
}

/** サイドバー・ヘッダー用。enabled のときだけ取得する（false なら通信せず、保持値があればそれを返す） */
export function useInboxCountsSnapshot(enabled: boolean) {
  const counts = useSyncExternalStore(subscribeInboxCounts, getInboxCountsSnapshot);
  useEffect(() => {
    if (enabled) void ensureInboxCountsLoaded();
  }, [enabled]);
  return enabled ? counts : null;
}
