import { formatDuration } from '../statsFormat';
import { SectionCard } from './SectionFrame';
import { formatYen, formatYenPerHour } from './moneyFormat';
import type { StatsCostPerHourEntry } from '../../../services/api';

interface MoneyCostPerHourListProps {
  title: string;
  description?: string;
  /** サーバーが並べた順（best = 安い順 / worst = 高い順）をそのまま出す */
  entries: StatsCostPerHourEntry[];
}

/**
 * 円per時間の一覧。並び替えはしない —
 * best / worst のどちらの端かはサーバーが決めており、ここで並べ直すと意味が変わる。
 */
export function MoneyCostPerHourList({ title, description, entries }: MoneyCostPerHourListProps) {
  if (entries.length === 0) return null;

  return (
    <SectionCard title={title} description={description}>
      <ul className='space-y-1.5'>
        {entries.map((entry) => (
          <li key={entry.contentId} className='flex items-center gap-3 text-sm'>
            <span className='min-w-0 flex-1 truncate' title={entry.title}>
              {entry.title}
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
