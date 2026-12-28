/**
 * 責務: 「作品の種類を変える」ダイアログのフォーム状態（変える先・持ち主・作者・サイト・プラン）
 * 利用元: ChangeContentKindDialog
 * 依存: usePurchaseOwnerField / useSelectableEntityField / utils/contentKindChange
 * 注意: 変える先は未選択で始まる。移る先を切り替えても入力は残す（購入の持ち主とサブスク / SNS の作者は別々）。
 *       作者を替えたらプランを外す（handler で同時に null へ。effect は使わない）。プラン欄は作者を
 *       候補から確定するまで無効（planDisabled）。エラーは attempt() で送信を試みた後にだけ出す。
 */
import { useCallback, useMemo, useState } from 'react';
import type { ContentKind } from '../../../server/routes/contents/kindChangeTypes';
import type { ContentDetail } from '../../types/ui';
import {
  buildKindChangeBody,
  detachedItems,
  kindChangeError,
  kindOwnerInitial,
  ownerCarryNote,
  publisherDetachNote,
  siteNoSitesNote,
  siteState,
  type KindChangeFormValue,
  type KindSitePlatform
} from '../../utils/contentKindChange';
import { isPlatformSelectableFor } from '../../utils/platformSelectable';
import { usePurchaseOwnerField } from '../usePurchaseOwnerField';
import { useSelectableEntityField } from '../useSelectableEntityField';

export function useContentKindChangeForm({
  detail,
  platforms
}: {
  detail: ContentDetail;
  platforms: readonly KindSitePlatform[];
}) {
  const [to, setTo] = useState<ContentKind | null>(null);
  const [chosenPlatformId, setPlatformId] = useState<number | null | undefined>(undefined);
  const [chosenPlanId, setPlanId] = useState<number | null>(null);
  const [attempted, setAttempted] = useState(false);

  // 初期値は作者がいれば引き継ぐ。持ち主（購入）とサブスク / SNS の作者は別々に覚える
  const [ownerInitial] = useState(() => kindOwnerInitial(detail, 'purchase'));
  const [authorInitial] = useState(() => kindOwnerInitial(detail, 'subscription'));
  const owner = usePurchaseOwnerField(ownerInitial);
  const authorField = useSelectableEntityField(authorInitial.name, authorInitial.id);
  const { setName: setAuthorNameRaw, select: selectAuthorRaw } = authorField;
  const setAuthorName = useCallback(
    (v: string) => {
      setPlanId(null);
      setAuthorNameRaw(v);
    },
    [setAuthorNameRaw]
  );
  const selectAuthor = useCallback(
    (p: { id: number; name: string }) => {
      setPlanId(null);
      selectAuthorRaw(p);
    },
    [selectAuthorRaw]
  );
  const author = useMemo(
    () => ({ ...authorField, setName: setAuthorName, select: selectAuthor }),
    [authorField, setAuthorName, selectAuthor]
  );

  // 移る先で使えないサイトを選んでいたら、選んでいないことにする
  const platformId =
    typeof chosenPlatformId === 'number' &&
    to &&
    !isPlatformSelectableFor(
      to,
      platforms.find((p) => p.id === chosenPlatformId)?.type ?? 'purchase'
    )
      ? undefined
      : chosenPlatformId;
  const planDisabled = author.id === null;
  const planId = to === 'subscription' && !planDisabled ? chosenPlanId : null;

  const effectiveTo = to ?? 'purchase';
  const site = useMemo(
    () => siteState(detail, effectiveTo, platforms),
    [detail, effectiveTo, platforms]
  );
  const value = useMemo<KindChangeFormValue>(
    () => ({
      to,
      owner: owner.value,
      author: { name: author.name, id: author.id },
      platformId,
      planId
    }),
    [to, owner.value, author.name, author.id, platformId, planId]
  );
  const error = attempted ? kindChangeError(value, site.status) : null;

  /** 送信を試みる。エラーなら null（以後エラーを表示）、通れば送るボディ */
  const attempt = useCallback(() => {
    setAttempted(true);
    if (kindChangeError(value, site.status)) return null;
    return buildKindChangeBody(value);
  }, [value, site.status]);

  return {
    to,
    setTo,
    owner,
    author,
    platformId,
    setPlatformId,
    planId,
    setPlanId,
    planDisabled,
    site,
    siteNote: to ? siteNoSitesNote(to, platforms) : null,
    detached: to ? detachedItems(detail, to) : null,
    carryNote: to ? ownerCarryNote(detail, to) : null,
    publisherNote: to ? publisherDetachNote(detail, to) : null,
    error,
    canSubmit: to !== null,
    attempt
  };
}
