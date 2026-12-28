import { SectionCard } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import { SubscriptionTargetBadge } from './SubscriptionTargetBadge';
import { formatMonthlyRate, formatYen } from './moneyFormat';
import type { StatsDormantSubscription } from '../../../services/api';

interface SubscriptionDeadListProps {
  entries: StatsDormantSubscription[];
}

/** 一度も取得・閲覧していない場合の表記。空欄にすると「取り忘れ」と区別が付かない */
function formatLastDay(day: string | null): string {
  return day ?? 'なし';
}

/**
 * 放置サブスクの一覧。
 *
 * **金銭統計で唯一「行動を促す」指標**なので、この一覧だけで解約を判断できるところまで出す
 * ——毎月いくら出ていくか（月額）・どれだけ続けているか（継続月数）・これまでいくら払ったか
 * （累計）・いつから触っていないか（最終取得 / 最終閲覧）。
 *
 * 色は要対応（{@link SECTION_SERIES.attention}）。ただし塗るのは行頭の点だけにして、
 * 行そのものを赤地にはしない。ここに並ぶのは「壊れているもの」ではなく
 * 「見直す候補」で、開くたびに画面が警告で埋まると読み飛ばされる。
 */
export function SubscriptionDeadList({ entries }: SubscriptionDeadListProps) {
  if (entries.length === 0) return null;

  // 「全部やめたら毎月いくら浮くか」。解約判断の入口になる数字なので見出しに置く。
  // ただし 1 件のときは行の月額と同じ数字になるので出さない（同じ値を 2 度読ませない）
  const monthlyTotal = entries.reduce((sum, entry) => sum + entry.monthlyAmount, 0);

  return (
    <SectionCard
      title='放置サブスク'
      aside={entries.length > 1 ? formatMonthlyRate(monthlyTotal) : undefined}
      description='支払いは続いているのに、新しい取得も閲覧も途絶えている契約'
    >
      <ul className='space-y-2.5'>
        {entries.map((entry) => (
          <li key={`${entry.targetKind}:${entry.targetId}`}>
            <div className='flex items-center gap-2 text-sm'>
              <span
                data-testid='dormant-marker'
                aria-hidden='true'
                className={`size-1.5 shrink-0 rounded-full ${SECTION_SERIES.attention.colorClass}`}
              />
              <SubscriptionTargetBadge kind={entry.targetKind} />
              <span className='min-w-0 flex-1 truncate' title={entry.name}>
                {entry.name}
              </span>
              <span className='shrink-0 tabular-nums'>
                {formatMonthlyRate(entry.monthlyAmount)}
              </span>
            </div>
            <p className='mt-0.5 pl-3.5 text-xs tabular-nums text-muted-foreground'>
              {`継続 ${entry.monthsActive}ヶ月・累計 ${formatYen(entry.totalPaid)}・最終取得 ${formatLastDay(entry.lastAcquiredAt)}・最終閲覧 ${formatLastDay(entry.lastViewedAt)}`}
            </p>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
