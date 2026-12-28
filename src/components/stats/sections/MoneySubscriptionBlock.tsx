import { SubscriptionCostPerHourList } from './SubscriptionCostPerHourList';
import { SubscriptionDeadList } from './SubscriptionDeadList';
import { SubscriptionRunningCost } from './SubscriptionRunningCost';
import { SubscriptionTimeline } from './SubscriptionTimeline';
import type { StatsMoney } from '../../../services/api';

interface MoneySubscriptionBlockProps {
  /** 節全体ではなくサブスク由来の 4 フィールドだけを受ける（Pick で narrow する規約） */
  money: Pick<
    StatsMoney,
    'running' | 'subscriptionCostPerHour' | 'dormantSubscriptions' | 'contractTimeline'
  >;
  /** 期間セレクタが「全期間」以外か。コスパの分母が全期間である旨の注記に使う */
  periodLimited?: boolean;
}

/**
 * 金銭の節のうち、サブスク由来の 4 枚をまとめる。
 *
 * 束ねる順は**行動の緊急度**。これから出ていく固定費 → 元が取れているか → 切る候補 →
 * 経緯（タイムライン）。数字の性格が「未来 / 現在 / 過去」の順に並ぶので、
 * 上から読むだけで「今どうするか」に辿り着く。
 *
 * 空判定は各部品が自前で行う（`MoneySection` と同じ流儀）。ここでは 4 枚とも空になる
 * ケースだけを見て、サブスクを使っていない蔵書に空の隙間を作らないようにする。
 */
export function MoneySubscriptionBlock({ money, periodLimited }: MoneySubscriptionBlockProps) {
  const hasAny =
    money.running.activeCount > 0 ||
    money.running.monthlyAmount > 0 ||
    money.subscriptionCostPerHour.length > 0 ||
    money.dormantSubscriptions.length > 0 ||
    money.contractTimeline.length > 0;
  if (!hasAny) return null;

  return (
    <>
      <SubscriptionRunningCost running={money.running} />

      <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
        <SubscriptionCostPerHourList
          entries={money.subscriptionCostPerHour}
          periodLimited={periodLimited}
        />
        <SubscriptionDeadList entries={money.dormantSubscriptions} />
      </div>

      <SubscriptionTimeline spans={money.contractTimeline} />
    </>
  );
}
