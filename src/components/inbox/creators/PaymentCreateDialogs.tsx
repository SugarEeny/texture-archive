import { CreatorFormDialog } from '../../master/CreatorFormDialog';
import { SubscriptionPlanFormDialog } from '../../master/SubscriptionPlanFormDialog';
import type { LinkRowPlatform } from '@/utils/entityLinkRows';
import type {
  CreatorSubmit,
  PlanSubmit
} from '../../../hooks/inbox/payments/usePaymentCreateActions';

interface Props {
  creatorOpen: boolean;
  planOpen: boolean;
  /** プランの作者の初期値（選択中のクリエイター） */
  authorId: number | null;
  /** プランの作者欄の選択肢（表示名つき。MasterData の creatorsWithId から） */
  creators: { id: number; name: string }[];
  /** クリエイターの外部リンク欄の候補 */
  platforms: LinkRowPlatform[];
  onCloseCreator: () => void;
  onClosePlan: () => void;
  onSubmitCreator: (data: CreatorSubmit) => Promise<void>;
  onSubmitPlan: (data: PlanSubmit) => Promise<void>;
}

/**
 * 決済の取り込みページの「クリエイターを作る」「プランを作る」ダイアログの束。状態は持たず
 * （`usePaymentCreateActions` が持つ）、開いている間だけマウントする（開き直すたびに入力が初期化される）。
 *
 * - クリエイター: 空のまま開く（同名別人がいるときの導線。名前でも別名でも一致が無いときはダイアログを使わず直接作る）
 * - プラン: `{ name: '', tier: 1, authorId, archivedAt: null }` で開く。初期値は「変更」に数えないが、
 *   プラン名が必須なので、名前を打てば保存できる
 */
export function PaymentCreateDialogs({
  creatorOpen,
  planOpen,
  authorId,
  creators,
  platforms,
  onCloseCreator,
  onClosePlan,
  onSubmitCreator,
  onSubmitPlan
}: Props) {
  return (
    <>
      {creatorOpen && (
        <CreatorFormDialog
          open
          onOpenChange={(open) => {
            if (!open) onCloseCreator();
          }}
          title='クリエイターを追加'
          platforms={platforms}
          onSubmit={onSubmitCreator}
        />
      )}
      {planOpen && (
        <SubscriptionPlanFormDialog
          open
          onOpenChange={(open) => {
            if (!open) onClosePlan();
          }}
          title='プランを追加'
          creators={creators}
          initialValues={{ name: '', tier: 1, authorId: authorId ?? 0, archivedAt: null }}
          onSubmit={onSubmitPlan}
        />
      )}
    </>
  );
}
