import { formatSize } from '../../utils/fileUtils';
import { UsageBar } from './UsageBar';
import { bucketLabel } from './storageLabels';
import type { UsageBucket } from '../../services/api/storageApi';

interface UsageBucketListProps {
  buckets: UsageBucket[];
  total: number;
}

/** 用途別の内訳。data ディレクトリの中身を実測で積み上げたもの */
export function UsageBucketList({ buckets, total }: UsageBucketListProps) {
  const segments = buckets.map((bucket) => ({
    id: bucket.id,
    bytes: bucket.bytes,
    colorClass: bucketLabel(bucket.id).colorClass
  }));

  return (
    <section className='rounded-lg border border-border bg-card p-4'>
      <div className='mb-3 flex items-baseline justify-between gap-2'>
        <h2 className='text-sm font-medium'>用途別</h2>
        <span className='text-sm tabular-nums text-muted-foreground'>{formatSize(total)}</span>
      </div>

      <UsageBar segments={segments} total={total} className='mb-3' />

      <ul className='space-y-2'>
        {buckets
          .filter((bucket) => bucket.bytes > 0)
          .map((bucket) => {
            const meta = bucketLabel(bucket.id);
            return (
              <li key={bucket.id} className='flex items-start gap-2 text-sm'>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${meta.colorClass}`} />
                <span className='min-w-0 flex-1'>
                  <span className='block'>{meta.label}</span>
                  {meta.description && (
                    <span className='block text-xs text-muted-foreground'>{meta.description}</span>
                  )}
                </span>
                <span className='shrink-0 tabular-nums text-muted-foreground'>
                  {formatSize(bucket.bytes)}
                </span>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
