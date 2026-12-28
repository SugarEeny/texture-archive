import { useCallback, useRef, useState } from 'react';
import { api } from '../../../services/api';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import {
  buildCreatorDeleteMessage,
  remainsListedAfterDelete,
  type CreatorDeleteInput
} from '../../../utils/creators/creatorDeletion';
import { refreshInboxCounts } from '../../../utils/inboxCountsStore';
import { logger } from '../../../utils/logger';
import type { InboxDeleteMessage } from '../../../utils/publishers/publisherDeletion';

const MOD = 'inbox/creatorDeletion';

export type CreatorDeleteRow = Pick<CreatorInboxItem, 'platformId' | 'externalId'> &
  CreatorDeleteInput;

interface Params {
  /** 一覧の取り直し（`useCreatorInbox().refresh`）。削除が通った後に呼ぶ */
  refresh: () => Promise<void>;
  /** 失敗の通知。画面は閉じられる帯（ErrorBanner）で見せる */
  onError: (message: string) => void;
}

/**
 * クリエイター 1 人の届いたプラン・プロフィールの削除。確認ダイアログの開閉と実行を持つ。
 *
 * `confirm()` は成功で `{ gone }`、失敗で null を返す。`gone` は**その人が一覧から消えたか**
 * （決済が無ければ消える。SP で詳細を閉じるかの判断に使う）。サーバーの束ね方
 * （決済の行がある支払先は残る）と同じ規則を `remainsListedAfterDelete` に置いてある。
 * 楽観更新はしない。取り直しの失敗は削除の失敗ではないのでログに残すだけ。
 */
export function useCreatorDeletion({ refresh, onError }: Params) {
  const [row, setRow] = useState<CreatorDeleteRow | null>(null);
  const [busy, setBusy] = useState(false);
  const runningRef = useRef(false);

  const request = useCallback((r: CreatorDeleteRow) => setRow(r), []);
  const cancel = useCallback(() => setRow(null), []);

  const confirm = useCallback(async (): Promise<{ gone: boolean } | null> => {
    if (row === null || runningRef.current) return null;
    runningRef.current = true;
    setBusy(true);
    try {
      await api.deleteInboxCreator({ platformId: row.platformId, externalId: row.externalId });
    } catch (err: unknown) {
      logger.error(MOD, 'プラン・プロフィールの削除に失敗', err, { externalId: row.externalId });
      onError(err instanceof Error && err.message ? err.message : '削除に失敗しました');
      runningRef.current = false;
      setBusy(false);
      setRow(null);
      return null;
    }
    await Promise.all([
      refresh().catch((err: unknown) => logger.warn(MOD, '削除後の一覧の取り直しに失敗', { err })),
      refreshInboxCounts().catch((err: unknown) =>
        logger.warn(MOD, '削除後の件数の取り直しに失敗', { err })
      )
    ]);
    runningRef.current = false;
    setBusy(false);
    setRow(null);
    return { gone: !remainsListedAfterDelete(row) };
  }, [row, refresh, onError]);

  const message: InboxDeleteMessage | null = row === null ? null : buildCreatorDeleteMessage(row);
  return { target: row, message, busy, request, confirm, cancel };
}
