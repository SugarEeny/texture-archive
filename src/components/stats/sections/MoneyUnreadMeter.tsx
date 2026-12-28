import { formatCount, formatPercent, toPercent } from '../statsFormat';
import { SectionCard } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import { formatYen } from './moneyFormat';
import type { StatsUnread } from '../../../services/api';

interface MoneyUnreadMeterProps {
  unread: StatsUnread;
}

/**
 * 積読金額のメーター。分母は「閲覧済みも含む蔵書全体」なので、
 * 満タンに近いほど買ったまま手を付けていないという読み方になる。
 *
 * 金額と件数の両方の割合を出す。安い作品ばかり積んでいる場合に
 * 片方だけでは実感とずれる（金額 5% / 件数 40% のような並びが起きる）。
 */
export function MoneyUnreadMeter({ unread }: MoneyUnreadMeterProps) {
  // そもそも有償の蔵書が無い場合は、空のメーターを置かず節ごと畳む
  if (unread.totalAmount <= 0 && unread.totalCount <= 0) return null;

  const hasUnread = unread.amount > 0 || unread.count > 0;

  return (
    // サブスクの支払いは作品に紐づかないので、この分母にも分子にも入らない。
    // 断らないと「積読が実感より少ない」と読まれる
    <SectionCard
      title='積読金額'
      description='買ったまま一度も開いていない作品（サブスクは含まない）'
    >
      {hasUnread ? (
        <>
          <div className='flex items-baseline justify-between gap-3'>
            <span className='text-xl leading-tight font-semibold tabular-nums'>
              {formatYen(unread.amount)}
            </span>
            <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>
              {`蔵書 ${formatYen(unread.totalAmount)}`}
            </span>
          </div>

          <div className='mt-2 h-2 w-full overflow-hidden rounded-full bg-muted'>
            <div
              data-testid='unread-meter-fill'
              className={`h-full ${SECTION_SERIES.unread.colorClass}`}
              style={{ width: `${toPercent(unread.amount, unread.totalAmount)}%` }}
            />
          </div>

          {/*
            dt に shrink-0 が要る。flex の既定は伸縮可なので、値（「100%（40/40件）」）が
            セル幅を超えるとラベル側が先に潰され、日本語は単語境界を持たないため
            **1文字ずつ縦に折れる**（狭い画面では実際にそうなっていた）
          */}
          <dl className='mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground'>
            <div className='flex items-baseline gap-1.5'>
              <dt className='shrink-0'>金額の割合</dt>
              <dd data-testid='unread-amount-ratio' className='tabular-nums'>
                {formatPercent(unread.amount, unread.totalAmount)}
              </dd>
            </div>
            <div className='flex items-baseline gap-1.5'>
              <dt className='shrink-0'>件数の割合</dt>
              <dd data-testid='unread-count-ratio' className='tabular-nums'>
                {`${formatPercent(unread.count, unread.totalCount)}（${formatCount(unread.count)}/${formatCount(unread.totalCount)}件）`}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <p className='text-sm text-muted-foreground'>積読はありません</p>
      )}
    </SectionCard>
  );
}
