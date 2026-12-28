import { subscriptionTargetLabel } from './subscriptionTarget';
import type { StatsContractTargetKind } from '../../../services/api';

/**
 * 契約対象が作家のプランか、プラットフォームの定額サービスかを示す小さなラベル。
 *
 * 塗りは凹み面（`bg-muted`）にして、行の主役である対象名より手前に出ないようにする。
 */
export function SubscriptionTargetBadge({ kind }: { kind: StatsContractTargetKind }) {
  return (
    <span className='shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground'>
      {subscriptionTargetLabel(kind)}
    </span>
  );
}
