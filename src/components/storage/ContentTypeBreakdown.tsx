import { formatSize } from '../../utils/fileUtils';
import { toPercent } from '../../utils/storageUsage';
import type { ContentTypeUsage } from '../../services/api/storageApi';

interface ContentTypeBreakdownProps {
  contentTypes: ContentTypeUsage[];
}

/**
 * コンテンツ種類別の内訳。
 * 視聴制限に関わらず全体値を出す（容量の数字だけでは作品が特定されないため）。
 */
export function ContentTypeBreakdown({ contentTypes }: ContentTypeBreakdownProps) {
  const total = contentTypes.reduce((sum, type) => sum + type.bytes, 0);
  const used = contentTypes.filter((type) => type.count > 0);

  return (
    <section className='rounded-lg border border-border bg-card p-4'>
      <h2 className='mb-3 text-sm font-medium'>種類別</h2>

      {used.length === 0 ? (
        <p className='text-sm text-muted-foreground'>作品がまだありません</p>
      ) : (
        <ul className='space-y-2'>
          {used.map((type) => (
            <li key={type.id} className='flex items-center gap-3 text-sm'>
              <span className='w-24 shrink-0 truncate'>{type.name}</span>
              <div className='h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted'>
                <div
                  className='h-full bg-primary'
                  style={{ width: `${toPercent(type.bytes, total)}%` }}
                />
              </div>
              <span className='w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
                {type.count}件
              </span>
              <span className='w-20 shrink-0 text-right tabular-nums text-muted-foreground'>
                {formatSize(type.bytes)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
