import { useCallback, useMemo, useState } from 'react';
import { useMasterData } from '../../../contexts/useMasterData';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { toPayeeRef, toPlanCreatorItem } from '../../../utils/creators/creatorInboxAdapters';
import {
  initialCreatorTab,
  paymentsPending,
  plansPending,
  profilePending,
  type CreatorTab
} from '../../../utils/creators/creatorInboxFilter';
import { quickCreateName } from '../../../utils/creators/creatorCandidates';
import { pickCreatorHeaderImages } from '../../../utils/creators/creatorHeaderImages';
import { describeSelectedCreator } from '../../../utils/payments/payeeCreatorView';
import { usePlanCreatorConfirm } from '../plans/usePlanCreatorConfirm';
import { useCreatorChoice } from './useCreatorChoice';
import { usePaymentsTab } from './usePaymentsTab';
import { useProfileTab } from './useProfileTab';
import { useSelectedCreatorImages } from './useSelectedCreatorImages';

interface Params {
  item: CreatorInboxItem;
  /** 左の一覧を取り直す（`useCreatorInbox().reload`） */
  reload: () => void;
  /** 確定・取り込みなどが成功したときに呼ぶ（件数の取り直しなど） */
  onConfirmed?: () => void;
}

/**
 * クリエイター詳細（右ペイン）の状態を 1 か所にまとめる。マスタのクリエイターの選択（`useCreatorChoice`）を
 * 3 つのタブ（プロフィール / プラン / 決済）が共有し、各タブのフックへ渡す。
 *
 * - **busy** = 3 タブのどれかが確定中、または決済の案を読み込み中、その場で作る操作中。
 *   選択欄・作るリンクの無効化に使う（子が親へ busy を報告する effect は持たない）。
 * - 選び直したら、プランの確定結果の文を消す（旧プラン画面と同じ規則）。
 * - 見出しの画像はマスタ → 届いた画像の順（`pickCreatorHeaderImages`）。プロフィールの確定で
 *   マスタの画像が埋まるので、確定の後はマスタ側も取り直す。
 * - タブの初期値は `initialCreatorTab`。状態は `item` に対して持つので、**呼び出し側は
 *   `key={creatorInboxKeyOf(item)}` で作り直す**。
 */
export function useCreatorDetail({ item, reload, onConfirmed }: Params) {
  const { creatorsWithId } = useMasterData();
  const choice = useCreatorChoice(item);
  const { selectedCreatorId, pickedCreatorId } = choice;

  const planItem = useMemo(() => toPlanCreatorItem(item), [item]);
  const plans = usePlanCreatorConfirm({
    item: planItem,
    creatorId: selectedCreatorId,
    reload,
    onConfirmed
  });
  const { resetOutcome } = plans;
  const { choose: chooseCreator } = choice;
  const choose = useCallback(
    (id: number | null) => {
      chooseCreator(id);
      resetOutcome();
    },
    [chooseCreator, resetOutcome]
  );

  const payments = usePaymentsTab({
    payee: item.payments === null ? null : toPayeeRef(item),
    creatorId: selectedCreatorId,
    pickedCreatorId,
    choose,
    reloadList: reload,
    onConfirmed
  });
  const images = useSelectedCreatorImages(selectedCreatorId);
  const { reload: reloadImages } = images;
  const onProfileConfirmed = useCallback(() => {
    reloadImages();
    onConfirmed?.();
  }, [reloadImages, onConfirmed]);
  const profile = useProfileTab({
    item,
    selectedCreatorId,
    reload,
    onConfirmed: onProfileConfirmed
  });
  const received = profile.detail?.profile ?? null;
  const headerImages = useMemo(
    () => pickCreatorHeaderImages({ master: images.master, received }),
    [images.master, received]
  );
  const { createCreatorByName, openCreatorDialog } = payments.create;

  // 同じ名前の候補が無い未選択は名前だけで作る（重複を作らない）。同名別人がいる・選択済みは空のダイアログ
  const newName =
    selectedCreatorId === null ? quickCreateName(item.name, item.creatorCandidates) : null;
  const onCreateCreator = useMemo(
    () => (newName !== null ? () => void createCreatorByName(newName) : openCreatorDialog),
    [newName, createCreatorByName, openCreatorDialog]
  );

  const [tab, setTab] = useState<CreatorTab>(() => initialCreatorTab(item));
  const busy =
    profile.isConfirming || plans.isConfirming || payments.busy || payments.fetched.isLoading;

  return {
    creators: creatorsWithId,
    creatorView: describeSelectedCreator(selectedCreatorId, item, creatorsWithId),
    selectedCreatorId,
    headerImages,
    changed: choice.changed,
    choose,
    onCreateCreator,
    tab,
    setTab,
    busy,
    pending: {
      profile: profilePending(item),
      plans: plansPending(item),
      payments: paymentsPending(item)
    },
    profile,
    plans,
    payments
  };
}
