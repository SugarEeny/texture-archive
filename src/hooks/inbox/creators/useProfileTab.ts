import { useCallback, useRef, useState } from 'react';
import { api } from '../../../services/api';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { describeCreatorConfirmResult } from '../../../utils/creators/creatorConfirmResult';
import { creatorInboxKeyOf } from '../../../utils/creators/creatorInboxFilter';
import { logger } from '../../../utils/logger';
import { useKeyedFetch } from '../payments/useKeyedFetch';

const MOD = 'inbox/creators';

interface Params {
  /** 見ているクリエイター。無ければ null */
  item: CreatorInboxItem | null;
  /** 選択中のマスタのクリエイター（`useCreatorChoice`）。無ければ null */
  selectedCreatorId: number | null;
  /** 成功したら一覧を取り直す（`useCreatorInbox().reload`） */
  reload: () => void;
  /** 成功したときに呼ぶ（件数の取り直しなど。呼び出し側が決める） */
  onConfirmed?: () => void;
}

/**
 * プロフィールタブ（届いたプロフィールとマスタの比較）と、クリエイターの確定。
 *
 * - **詳細**: `item.profile` があるときだけ取る。鍵は `${profileId}:${creatorId}` で、選択を変えた直後に
 *   前の応答を出さない（`useKeyedFetch`）。プロフィールが無い人は取らない。
 * - **確定**: 選択が無ければ何もしない。実行中の二重押しは ref で止める。プロフィールが無い人でも
 *   「対応づけ + プランの登録」として呼べる。成功したら結果の文を出し、一覧とこの詳細を取り直して
 *   `onConfirmed` を呼ぶ。失敗は `error`（選択は残す）。結果・エラーは確定した人に結びつけて持つ。
 * - `isConfirming`（busy）はコンテナが選択欄の無効化に使う。
 */
export function useProfileTab({ item, selectedCreatorId, reload, onConfirmed }: Params) {
  const itemKey = item === null ? null : creatorInboxKeyOf(item);
  const profileId = item?.profile?.id ?? null;
  const detailKey = profileId === null ? null : `${profileId}:${selectedCreatorId ?? ''}`;
  const {
    data: detail,
    isLoading,
    error: detailError,
    reload: reloadDetail
  } = useKeyedFetch(
    detailKey,
    () => api.getInboxCreatorProfile(profileId ?? 0, selectedCreatorId),
    'プロフィールの取得に失敗しました'
  );

  const [outcome, setOutcome] = useState<{
    key: string;
    message: string | null;
    error: string | null;
  } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const runningRef = useRef(false);

  const confirm = useCallback(async () => {
    if (item === null || itemKey === null || selectedCreatorId === null) return;
    if (runningRef.current) return;
    runningRef.current = true;
    setIsConfirming(true);
    setOutcome(null);
    try {
      const res = await api.confirmInboxCreator({
        platformId: item.platformId,
        externalId: item.externalId,
        creatorId: selectedCreatorId
      });
      setOutcome({ key: itemKey, message: describeCreatorConfirmResult(res), error: null });
      reload();
      reloadDetail();
      onConfirmed?.();
    } catch (err) {
      logger.error(MOD, 'クリエイターの確定に失敗しました', err, { key: itemKey });
      const message =
        err instanceof Error && err.message ? err.message : 'クリエイターの確定に失敗しました';
      setOutcome({ key: itemKey, message: null, error: message });
    } finally {
      runningRef.current = false;
      setIsConfirming(false);
    }
  }, [item, itemKey, selectedCreatorId, reload, reloadDetail, onConfirmed]);

  const shown = outcome !== null && outcome.key === itemKey ? outcome : null;
  return {
    detail,
    isLoading,
    /** 詳細の取得の失敗 */
    detailError,
    confirm,
    isConfirming,
    message: shown?.message ?? null,
    /** 確定の失敗 */
    error: shown?.error ?? null
  };
}
