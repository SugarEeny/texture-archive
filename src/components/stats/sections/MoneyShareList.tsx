import { formatCount, toPercent } from '../statsFormat';
import { SectionCard } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import { formatYen } from './moneyFormat';
import type { StatsSpendingShare } from '../../../services/api';

interface MoneyShareListProps {
  title: string;
  entries: StatsSpendingShare[];
  /** 集計の但し書き（作家別は合計が支出と一致しない等） */
  note?: string;
}

/** 一覧に出す上限。これを超えた分は件数だけ示す */
const MAX_ROWS = 10;

/**
 * 出版社別・作家別の支出シェア。
 *
 * 円グラフにはしない。上位数件の比較しか読めない一方で、
 * 「どこに一番使ったか」は横棒の長さで十分に伝わる（storage の種類別と同じ意匠）。
 * バーの分母は**一覧内の最大額**にする。全体合計に対する比だと、
 * 上位が団子のとき差がまったく見えなくなる。
 *
 * **支出 0 の行は落とし、上位 {@link MAX_ROWS} 件だけ出す。** サーバーは種別内訳と同じ流儀で
 * 「0円の出版社・作家も欠落させない」形で返すが、こちらのマスタは実運用で数百件になり得るので、
 * そのまま並べると ¥0 の行だけで画面が埋まる（実機で 15社 + 20人が全部 ¥0 で並んだ）。
 */
export function MoneyShareList({ title, entries, note }: MoneyShareListProps) {
  const paid = entries.filter((entry) => entry.amount > 0);
  if (paid.length === 0) return null;

  const shown = paid.slice(0, MAX_ROWS);
  const restCount = paid.length - shown.length;
  const max = shown.reduce((top, entry) => Math.max(top, entry.amount), 0);

  return (
    <SectionCard title={title} description={note}>
      <ul className='space-y-1.5'>
        {shown.map((entry) => (
          <li key={entry.id} className='flex items-center gap-3 text-sm'>
            <span className='min-w-0 flex-1 truncate' title={entry.name}>
              {entry.name}
            </span>
            <div className='hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted sm:block'>
              <div
                data-testid='share-bar-fill'
                className={`h-full ${SECTION_SERIES.spending.colorClass}`}
                style={{ width: `${toPercent(entry.amount, max)}%` }}
              />
            </div>
            <span className='w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
              {`${formatCount(entry.count)}件`}
            </span>
            <span className='w-20 shrink-0 text-right tabular-nums'>{formatYen(entry.amount)}</span>
          </li>
        ))}
      </ul>
      {restCount > 0 && (
        <p className='mt-2 text-xs text-muted-foreground'>{`ほか ${restCount}件`}</p>
      )}
    </SectionCard>
  );
}
