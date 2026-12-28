import { useCallback, useState } from 'react';
import { api } from '../../services/api';
import { collectedTitleOf } from '../../utils/collected/collectedRoutes';
import { invalidateCollectedResolved } from '../../utils/collected/collectedResolvedCache';
import { logger } from '../../utils/logger';
import type { CollectedDeleteTarget } from '../../utils/collected/collectedDeletion';
import type { CollectedItem } from '../../services/api/inboxApi';

const MOD = 'inbox/collectedDeletion';

interface Params {
  /** 削除できた行を一覧から外す（`useCollectedList.removeItems`） */
  removeItems: (items: CollectedItem[]) => void;
  /** 削除が通った後の後始末（選択の解除） */
  onDeleted: () => void;
  /** 失敗の通知。画面は閉じられる帯（ErrorBanner）で見せる */
  onError: (message: string) => void;
}

/** 確認ダイアログに出している対象と、実際に消す行 */
interface Pending {
  items: CollectedItem[];
  target: CollectedDeleteTarget;
}

function sameItems(a: CollectedItem[], b: CollectedItem[]): boolean {
  return a.length === b.length && a.every((item, i) => item.id === b[i].id);
}

/**
 * 採録の削除（単品 / 一括）。確認ダイアログの開閉と実行を持つ。
 *
 * **一括の内訳（紐付け済み・購入ありの件数）は下見の口から取る。** 一覧の応答は
 * money 境界のため購入情報を一切返しておらず、クライアントだけでは数えられない。
 * 下見が失敗しても**削除自体は止めない** — 内訳は情報であって可否ではないので、
 * 警告枠を出さないまま確認を続けられるようにする（ログには残す）。
 *
 * 楽観更新はしない。応答が返ってから一覧を更新するので、失敗したときに行が消えたまま
 * 戻らない状態にならない。
 */
export function useCollectedDeletion({ removeItems, onDeleted, onError }: Params) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * 右パネルの「削除」。購入の値は呼び出し側（既に `/resolved` を持っている）が渡す。
   * `purchase.imported` は取り込み済みか＝「取り込み済み」の印が実際に付いているか
   */
  const requestSingle = useCallback(
    (
      item: CollectedItem,
      purchase: { purchasedAt: string; amount: string; imported: boolean } | null,
      purchaseUnknown: boolean
    ) => {
      setPending({
        items: [item],
        target: {
          kind: 'single',
          title: collectedTitleOf(item),
          keyLabel: `${item.platform} · ${item.externalId}`,
          purchase,
          purchaseUnknown
        }
      });
    },
    []
  );

  /** 選択バーの「削除」。内訳は下見が届き次第あとから足す */
  const requestBulk = useCallback((items: CollectedItem[]) => {
    if (items.length === 0) return;
    setPending({ items, target: { kind: 'bulk', count: items.length, breakdown: null } });

    api
      .previewCollectedDelete(items.map((it) => it.id))
      .then((preview) => {
        setPending((prev) => {
          // 下見の往復中に対象が変わっていたら捨てる（古い内訳を新しい確認に出さない）
          if (prev === null || prev.target.kind !== 'bulk' || !sameItems(prev.items, items)) {
            return prev;
          }
          return {
            ...prev,
            target: {
              ...prev.target,
              breakdown: { linked: preview.linked, purchased: preview.purchased }
            }
          };
        });
      })
      .catch((err: unknown) => {
        // 内訳が出ないだけで削除はできる。帯は出さずログに残す
        logger.warn(MOD, '削除の下見に失敗（内訳なしで続行）', { count: items.length, err });
      });
  }, []);

  const cancel = useCallback(() => setPending(null), []);

  const confirm = useCallback(() => {
    if (pending === null || busy) return;
    const { items } = pending;
    setBusy(true);

    const request =
      items.length === 1
        ? api.deleteCollected(items[0].id)
        : api.deleteCollectedBatch(items.map((it) => it.id));

    void request
      .then(() => {
        items.forEach((it) => invalidateCollectedResolved(it.id));
        removeItems(items);
        onDeleted();
        setPending(null);
      })
      .catch((err: unknown) => {
        logger.error(MOD, '採録の削除に失敗', err, { ids: items.map((it) => it.id) });
        onError(err instanceof Error && err.message ? err.message : '採録の削除に失敗しました');
        setPending(null);
      })
      .finally(() => setBusy(false));
  }, [pending, busy, removeItems, onDeleted, onError]);

  return {
    /** null なら確認ダイアログを出さない */
    target: pending?.target ?? null,
    busy,
    requestSingle,
    requestBulk,
    confirm,
    cancel
  };
}
