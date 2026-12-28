import type { usePlanCreatorConfirm } from '../../../hooks/inbox/plans/usePlanCreatorConfirm';
import type { CreatorInboxItem } from '../../../services/api/inboxCreatorsApi';
import { ReceivedPlansSection } from './ReceivedPlansSection';
import { PlanConfirmBar } from './PlanConfirmBar';

interface Props {
  item: CreatorInboxItem;
  tab: ReturnType<typeof usePlanCreatorConfirm>;
  /** マスタのクリエイターを選んでいる */
  canConfirm: boolean;
  /** 選んだ人が覚えた対応と違う（確定すると対応を覚え直す） */
  changed: boolean;
  /** pc = 確定の帯は詳細の下のカード / sp = 下端に固定 */
  variant?: 'pc' | 'sp';
}

/**
 * プランタブの中身（表示だけ。状態は `useCreatorDetail` の `usePlanCreatorConfirm`）。
 * 届いたプラン → 結果 / エラー → 確定の帯。プランが届いていない人は空の注記。
 */
export function PlansTabBody({ item, tab, canConfirm, changed, variant = 'pc' }: Props) {
  const { plans } = item;
  if (plans === null) {
    return <p className='text-sm text-muted-foreground'>プランはまだ届いていません</p>;
  }
  return (
    <div className='flex min-w-0 flex-col gap-4'>
      <ReceivedPlansSection plans={plans.plans} hint={null} />

      {tab.message !== null && (
        <p role='status' className='text-xs text-muted-foreground'>
          {tab.message}
        </p>
      )}
      {tab.error !== null && (
        <p role='alert' className='text-xs text-destructive'>
          {tab.error}
        </p>
      )}

      <PlanConfirmBar
        creatorName={item.name}
        unregisteredCount={plans.unregisteredCount}
        goneUnboundCount={plans.goneUnboundCount}
        changed={changed}
        canConfirm={canConfirm}
        isConfirming={tab.isConfirming}
        onConfirm={tab.confirm}
        variant={variant === 'sp' ? 'fixed' : 'inline'}
      />
    </div>
  );
}
