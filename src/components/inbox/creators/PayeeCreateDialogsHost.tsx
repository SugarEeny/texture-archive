import { useMemo } from 'react';
import { useMasterData } from '../../../contexts/useMasterData';
import { usePlatforms } from '../../../hooks/usePlatforms';
import type { usePaymentCreateActions } from '../../../hooks/inbox/payments/usePaymentCreateActions';
import { creatorDisplayLabel } from '../../../utils/creatorDisplayLabel';
import { PaymentCreateDialogs } from './PaymentCreateDialogs';

interface Props {
  create: ReturnType<typeof usePaymentCreateActions>;
}

/**
 * 「クリエイターを作る」「プランを作る」ダイアログの置き場。**どちらかが開いている間だけマウントする**
 * （外リンク欄のためのプラットフォーム一覧の取得を、開くまで走らせない。開き直すたびに入力も初期化される）。
 * プランの作者欄の選択肢は MasterData の `creatorsWithId`（表示名つき）。作ったばかりのクリエイターは
 * `usePaymentCreateActions` が MasterData を取り直してから選ぶので、作者欄に必ず出る。
 */
export function PayeeCreateDialogsHost({ create }: Props) {
  const { creatorsWithId } = useMasterData();
  const { platforms } = usePlatforms();
  const creators = useMemo(
    () => creatorsWithId.map((c) => ({ id: c.id, name: creatorDisplayLabel(c) })),
    [creatorsWithId]
  );
  return (
    <PaymentCreateDialogs
      creatorOpen={create.creatorDialogOpen}
      planOpen={create.planDialog !== null}
      authorId={create.authorId}
      creators={creators}
      platforms={platforms}
      onCloseCreator={create.closeCreatorDialog}
      onClosePlan={create.closePlanDialog}
      onSubmitCreator={create.submitCreator}
      onSubmitPlan={create.submitPlan}
    />
  );
}
