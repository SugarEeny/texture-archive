import { CalendarClock, CalendarRange, Repeat } from 'lucide-react';
import { StatTile } from '../StatTile';
import { formatCount } from '../statsFormat';
import { SectionCard } from './SectionFrame';
import { formatYen } from './moneyFormat';
import type { StatsSubscriptionRunning } from '../../../services/api';

interface SubscriptionRunningCostProps {
  running: StatsSubscriptionRunning;
}

/**
 * 継続中サブスクのランニングコスト。
 *
 * **この節だけが過去の集計ではない。** 同じ画面に並ぶ支出タイルが「これまでに払った額」
 * なのに対して、ここは「解約しない限りこれから毎月出ていく額」を出す。取り違えると
 * 解約判断がまるごと狂うので、説明文で必ず時間の向きを示すこと。
 *
 * 年換算は `monthlyAmount * 12` を自前で計算し直さない。年額契約を 1/12 に均す丸めが
 * サーバー側に入っており、ここで掛け直すと 12 倍された誤差が乗る。
 */
export function SubscriptionRunningCost({ running }: SubscriptionRunningCostProps) {
  // 解約済みしか無い場合に ¥0 のタイルだけを並べない（積読メーターと同じ流儀）
  if (running.activeCount <= 0 && running.monthlyAmount <= 0) return null;

  return (
    <SectionCard
      title='ランニングコスト'
      description='継続中の契約に今後かかり続ける固定費。これまでに払った額ではない'
    >
      <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
        <StatTile
          label='月あたり'
          value={formatYen(running.monthlyAmount)}
          hint='年額の契約は 1/12 に均した額'
          icon={CalendarClock}
        />
        <StatTile
          label='年換算'
          value={formatYen(running.yearlyAmount)}
          hint='今のまま 12ヶ月続けた場合'
          icon={CalendarRange}
        />
        <StatTile
          label='継続中の契約'
          value={`${formatCount(running.activeCount)}件`}
          hint='買い切り（1回のみ）の契約は数えない'
          icon={Repeat}
        />
      </div>
    </SectionCard>
  );
}
