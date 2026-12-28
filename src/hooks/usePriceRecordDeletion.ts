import { useCallback, useRef, useState } from 'react';
import { api } from '../services/api';
import { logger } from '../utils/logger';
import type { ContentDetailPriceRecord } from '../types/ui';

const MOD = 'content-detail/priceRecordDeletion';

/**
 * 価格記録の削除（単品のみ。実データは1作品あたり最大2件で一括は要らない）。
 * 確認ダイアログの開閉と実行を持つ。
 *
 * **楽観更新はしない。** 応答が返ってから `deletedIds` に足すので、失敗したときに
 * 行が消えたまま戻らない状態にならない（一覧側は `deletedIds` を見て自分でフィルタする）。
 *
 * **busy の二重防止は ref で行う。** `confirm()` を同じ描画サイクル内で連続で呼ばれても
 * （state の busy は次の再描画まで反映されない）、`busyRef` は同期に立つので2回目を弾ける。
 */
export function usePriceRecordDeletion(contentId: number) {
  const [target, setTarget] = useState<ContentDetailPriceRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const busyRef = useRef(false);

  const request = useCallback((record: ContentDetailPriceRecord) => {
    setTarget(record);
  }, []);

  const cancel = useCallback(() => {
    setTarget(null);
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const confirm = useCallback(() => {
    if (target === null || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const recordId = target.id;

    void api
      .deletePriceRecord(contentId, recordId)
      .then(() => {
        setDeletedIds((prev) => new Set(prev).add(recordId));
        setTarget(null);
      })
      .catch((err: unknown) => {
        logger.error(MOD, '価格記録の削除に失敗', err, { contentId, recordId });
        setError(
          err instanceof Error && err.message ? err.message : '価格記録の削除に失敗しました'
        );
        setTarget(null);
      })
      .finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
  }, [target, contentId]);

  return { target, busy, error, deletedIds, request, confirm, cancel, dismissError };
}
