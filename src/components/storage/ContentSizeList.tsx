import { ContentSizeRow } from './ContentSizeRow';
import { formatSize } from '../../utils/fileUtils';
import type { ContentUsageList } from '../../services/api/storageApi';

interface ContentSizeListProps {
  contents: ContentUsageList;
}

/**
 * 作品別の容量一覧（容量の降順）。視聴制限で見えない作品は含まれない。
 *
 * サーバー側で上位だけに切られて届くので、ここでは並べ直さない。溢れた分は
 * 「消す価値があるか」を判断できるよう、件数だけでなく合計容量も添えて注記する。
 */
export function ContentSizeList({ contents }: ContentSizeListProps) {
  const { items, restCount, restBytes } = contents;
  // 降順で届く前提なので先頭が最大。バー幅の分母に使う
  const maxBytes = items.length > 0 ? items[0].bytes : 0;

  return (
    <section className='rounded-lg border border-border bg-card p-4'>
      <div className='mb-1 flex items-baseline justify-between gap-3'>
        <h2 className='text-sm font-medium'>作品別</h2>
        {restCount > 0 && (
          <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
            {`上位${items.length}件 / 全 ${items.length + restCount}件`}
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p className='text-sm text-muted-foreground'>表示できる作品がありません</p>
      ) : (
        <ul>
          {items.map((usage) => (
            <ContentSizeRow key={usage.id} usage={usage} maxBytes={maxBytes} />
          ))}
        </ul>
      )}

      {restCount > 0 && (
        <p className='mt-2 text-xs text-muted-foreground'>
          {`ほか ${restCount}件（${formatSize(restBytes)}）`}
        </p>
      )}
    </section>
  );
}
