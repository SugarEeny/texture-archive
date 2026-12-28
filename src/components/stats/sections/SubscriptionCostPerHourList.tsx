import { formatDuration } from '../statsFormat';
import { SectionCard } from './SectionFrame';
import { formatYen, formatYenPerHour } from './moneyFormat';
import { SubscriptionTargetBadge } from './SubscriptionTargetBadge';
import type { StatsSubscriptionCostEntry } from '../../../services/api';

interface SubscriptionCostPerHourListProps {
  /** サーバーが並べた順（円/時間の昇順 = コスパの良い順）をそのまま出す */
  entries: StatsSubscriptionCostEntry[];
  /**
   * 期間セレクタが「全期間」以外か。分子と分母の期間が食い違う旨の注記を出す。
   * @see {@link SubscriptionCostPerHourList} の JSDoc
   */
  periodLimited?: boolean;
}

/**
 * 対象（プラン / プラットフォーム）ごとの円per時間。
 *
 * 作品単位の {@link MoneyCostPerHourList} とは**別部品**にしてある。あちらは `contentId` を
 * 鍵に持つ形で、サブスクは「1回の支払い → N作品」なので同じ型には収まらない
 * （収めるには按分が要り、按分は数字を嘘にする）。
 *
 * **分子と分母で期間が食い違う。** 支払額は選択期間内の課金イベント、閲覧時間は全期間の合計。
 * 30日で絞ると「¥1,000 ÷ 300時間」のような、実感からかけ離れて安い単価が出る。
 * 作品単位のコスパも同じ非対称を持つが、サブスクは月々の課金が期間で素直に削れるぶん
 * 桁で効いてくるので、全期間以外では必ず断り書きを出す。
 */
export function SubscriptionCostPerHourList({
  entries,
  periodLimited = false
}: SubscriptionCostPerHourListProps) {
  if (entries.length === 0) return null;

  return (
    <SectionCard
      title='サブスクのコスパ'
      description={
        periodLimited
          ? '支払額は選択期間内・閲覧時間は全期間の合計。期間を絞るほど単価は安く出る'
          : '対象ごとの 1 時間あたりの単価'
      }
    >
      <ul className='space-y-1.5'>
        {entries.map((entry) => (
          <li
            key={`${entry.targetKind}:${entry.targetId}`}
            className='flex items-center gap-2 text-sm'
          >
            <SubscriptionTargetBadge kind={entry.targetKind} />
            <span className='min-w-0 flex-1 truncate' title={entry.name}>
              {entry.name}
            </span>
            <span className='w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
              {formatDuration(entry.viewedMs)}
            </span>
            <span className='w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
              {formatYen(entry.amount)}
            </span>
            <span className='w-24 shrink-0 text-right tabular-nums'>
              {formatYenPerHour(entry.yenPerHour)}
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
