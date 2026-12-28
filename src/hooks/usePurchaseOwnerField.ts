import { useCallback, useMemo, useState } from 'react';
import { useSelectableEntityField } from './useSelectableEntityField';
import type {
  PurchaseOwnerInitial,
  PurchaseOwnerKind,
  PurchaseOwnerValue
} from '../utils/purchaseOwner';

type Person = { id: number; name: string };

/**
 * 購入の持ち主（サークル / 作者）の欄の状態。
 * 種類ごとに「名前 + 候補から選んだ id」を別々に覚え、送るのは選んでいる種類だけ
 * （purchaseOwnerPayload）。切り替えても値は消さない（「サークル『X』に戻す」のため）。
 *
 * 書き口は**呼ぶと種類もその側へ切り替える**。取り込み・引き継ぎは `selectPublisher` /
 * `selectPurchaseAuthor` を呼ぶだけで、どちらの側になるかを別に気にしなくてよい。
 * 作者側の名前を `authorName` にしないのは、metadataImportBridge が `setAuthorName` の有無で
 * 「定期購読 / SNS のページ」と判定しているため（購入ページでその分岐が動いてしまう）。
 */
export function usePurchaseOwnerField(initial?: PurchaseOwnerInitial) {
  const [kind, setKind] = useState<PurchaseOwnerKind>(initial?.kind ?? 'publisher');
  const isPub = initial?.kind === 'publisher';
  const publisher = useSelectableEntityField(isPub ? initial.name : '', isPub ? initial.id : null);
  const isAuth = initial?.kind === 'author';
  const author = useSelectableEntityField(isAuth ? initial.name : '', isAuth ? initial.id : null);
  const { setName: setPubName, select: selectPub, reset: resetPub } = publisher;
  const { setName: setAuthName, select: selectAuth, reset: resetAuth } = author;

  const setPublisherName = useCallback(
    (v: string) => {
      setKind('publisher');
      setPubName(v);
    },
    [setPubName]
  );
  const selectPublisher = useCallback(
    (p: Person) => {
      setKind('publisher');
      selectPub(p);
    },
    [selectPub]
  );
  const setPurchaseAuthorName = useCallback(
    (v: string) => {
      setKind('author');
      setAuthName(v);
    },
    [setAuthName]
  );
  const selectPurchaseAuthor = useCallback(
    (p: Person) => {
      setKind('author');
      selectAuth(p);
    },
    [selectAuth]
  );

  // 持ち主は片方だけなので、初期値は種類と 1 組の値。もう片方は空へ戻す
  const reset = useCallback(
    (initial: PurchaseOwnerInitial) => {
      setKind(initial.kind);
      if (initial.kind === 'publisher') {
        resetPub(initial.name, initial.id);
        resetAuth('', null);
      } else {
        resetAuth(initial.name, initial.id);
        resetPub('', null);
      }
    },
    [resetPub, resetAuth]
  );

  const value = useMemo<PurchaseOwnerValue>(
    () => ({
      kind,
      publisher: { name: publisher.name, id: publisher.id },
      author: { name: author.name, id: author.id }
    }),
    [kind, publisher.name, publisher.id, author.name, author.id]
  );

  return {
    value,
    setKind,
    setPublisherName,
    selectPublisher,
    setPurchaseAuthorName,
    selectPurchaseAuthor,
    reset
  };
}
