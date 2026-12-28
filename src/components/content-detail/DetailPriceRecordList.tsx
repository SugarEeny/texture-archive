import { Receipt, Trash2 } from 'lucide-react';
import { Tag } from '../common/Tag';
import { buildPriceRecordRow } from '../../utils/priceRecordRows';
import type { ContentDetailPriceRecord } from '../../types/ui';

interface Props {
  records: ContentDetailPriceRecord[];
  onRequestDelete: (record: ContentDetailPriceRecord) => void;
}

/**
 * 価格記録の一覧（情報タブ）。**API も state も持たない純表示。**
 *
 * 実データは1作品あたり最大2件（paid + 同日の list）なので仮想化しない
 * （§7.7 の仮想化は「数百件を扱う可能性のあるリスト」向けで、こちらは対象外）。
 *
 * **削除ボタンはホバーで出し入れしない。** 常時表示にしないとタッチ操作で到達できない
 * （`DetailFileListRow` の `FileDownloadButton` と同じ判断）。
 */
export function DetailPriceRecordList({ records, onRequestDelete }: Props) {
  if (records.length === 0) return null;

  return (
    <div>
      <h3 className='mb-4 flex items-center gap-2 text-base font-semibold'>
        <Receipt className='size-4 shrink-0 text-muted-foreground' />
        価格記録
      </h3>
      <div className='flex flex-col'>
        {records.map((record) => {
          const row = buildPriceRecordRow(record);
          const deleteLabel = `${row.typeLabel} ${row.amount} · ${row.acquiredAt} の記録を削除`;
          return (
            <div
              key={record.id}
              className='flex min-h-11 items-center gap-3 rounded-lg px-3 py-1.5 hover:bg-accent'
            >
              <Tag>{row.typeLabel}</Tag>
              {/* 日時 + 由来はひとまとまりで、幅が足りないときだけ金額の下の 2 行目へ回る
                  （ミリ秒まである日時で、狭い幅だと由来が潰れて消えていた） */}
              <div className='flex min-w-0 grow flex-wrap items-baseline gap-x-3 gap-y-0.5'>
                <span className='shrink-0 text-sm font-semibold tabular-nums'>{row.amount}</span>
                <span className='flex min-w-0 items-baseline gap-3'>
                  <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                    {row.acquiredAt}
                  </span>
                  <span className='truncate text-[11px] text-muted-foreground'>{row.origin}</span>
                </span>
              </div>
              <button
                type='button'
                aria-label={deleteLabel}
                onClick={() => onRequestDelete(record)}
                className='shrink-0 rounded-sm p-1 text-muted-foreground hover:text-destructive'
              >
                <Trash2 className='size-4' />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
