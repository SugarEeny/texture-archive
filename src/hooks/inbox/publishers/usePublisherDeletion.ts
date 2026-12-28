import { useCallback, useRef, useState } from 'react';
import { api } from '../../../services/api';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';
import { refreshInboxCounts } from '../../../utils/inboxCountsStore';
import { logger } from '../../../utils/logger';
import type { PublisherDeleteTarget } from '../../../utils/publishers/publisherDeletion';

const MOD = 'inbox/publisherDeletion';

type Row = Pick<PublisherInboxItem, 'profileId' | 'name' | 'platform' | 'remembered'>;

interface Params {
  /** 一覧の取り直し（`usePublisherInbox().refresh`）。削除が通った後に呼ぶ */
  refresh: () => Promise<void>;
  /** 削除が通った後の後始末（選択の解除など） */
  onDeleted?: () => void;
  /** 失敗の通知。画面は閉じられる帯（ErrorBanner）で見せる */
  onError: (message: string) => void;
}

interface Pending {
  rows: Row[];
  target: PublisherDeleteTarget;
}

/**
 * パブリッシャーの届いたプロフィールの削除（単品 / まとめて）。確認ダイアログの開閉と実行を持つ。
 * 楽観更新はしない。応答が返ってから一覧と件数を取り直すので、失敗した行は残る。
 * 取り直しの失敗は削除の失敗ではない（削除は済んでいる）ので、ログに残すだけにする。
 */
export function usePublisherDeletion({ refresh, onDeleted, onError }: Params) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const runningRef = useRef(false);

  const requestSingle = useCallback((row: Row) => {
    setPending({ rows: [row], target: { kind: 'single', item: row } });
  }, []);

  const requestBulk = useCallback((rows: Row[]) => {
    if (rows.length === 0) return;
    setPending({ rows, target: { kind: 'bulk', items: rows } });
  }, []);

  const cancel = useCallback(() => setPending(null), []);

  const confirm = useCallback(() => {
    if (pending === null || runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    const ids = pending.rows.map((r) => r.profileId);
    const request =
      ids.length === 1 ? api.deletePublisherProfile(ids[0]) : api.deletePublisherProfiles(ids);

    void request
      .then(async () => {
        await Promise.all([
          refresh().catch((err: unknown) =>
            logger.warn(MOD, '削除後の一覧の取り直しに失敗', { err })
          ),
          refreshInboxCounts().catch((err: unknown) =>
            logger.warn(MOD, '削除後の件数の取り直しに失敗', { err })
          )
        ]);
        onDeleted?.();
      })
      .catch((err: unknown) => {
        logger.error(MOD, 'プロフィールの削除に失敗', err, { ids });
        onError(
          err instanceof Error && err.message ? err.message : 'プロフィールの削除に失敗しました'
        );
      })
      .finally(() => {
        runningRef.current = false;
        setBusy(false);
        setPending(null);
      });
  }, [pending, refresh, onDeleted, onError]);

  return { target: pending?.target ?? null, busy, requestSingle, requestBulk, confirm, cancel };
}
