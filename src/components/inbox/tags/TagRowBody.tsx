import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import { tagCountsLabel } from '../../../utils/tagInbox/tagInboxView';
import { cn } from '../../../lib/utils';

const PILL =
  'inline-flex h-5.5 min-w-0 items-center rounded-full bg-muted px-2.5 text-[11px] font-medium';

interface Props {
  item: TagInboxItem;
  /** id → サイト名 */
  platformNames: ReadonlyMap<number, string>;
  /** 似た登録済みのタグの名前 */
  similarName?: string | null;
  selected?: boolean;
}

export function PlatformPills({
  ids,
  platformNames,
  limit = Infinity,
  className
}: {
  ids: readonly number[];
  platformNames: ReadonlyMap<number, string>;
  /** これより多ければ「ほか n」にまとめる */
  limit?: number;
  className?: string;
}) {
  const pill = cn(PILL, 'max-w-32 text-muted-foreground', className);
  return (
    <>
      {ids.slice(0, limit).map((id) => (
        <span key={id} className={pill}>
          <span className='truncate'>{platformNames.get(id) ?? '不明なサイト'}</span>
        </span>
      ))}
      {ids.length > limit && <span className={pill}>ほか {ids.length - limit}</span>}
    </>
  );
}

/** 1 行に出すサイトの数。多くのサイトに出るタグで、名前が押し出されないようにする */
const SITES_SHOWN = 2;

/** タグ 1 行の中身。PC は 1 段に名前と印を並べ、SP は印を 3 段目へ送る */
export function TagRowBody({ item, platformNames, similarName, selected = false }: Props) {
  const pillTone = selected ? 'bg-card text-primary' : undefined;
  return (
    <span className='flex min-w-0 flex-1 flex-col gap-x-3 gap-y-1 lg:flex-row lg:items-center'>
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='truncate text-sm font-semibold'>{item.name}</span>
        <span
          className={cn(
            'truncate text-xs font-medium tabular-nums',
            selected ? 'text-primary' : 'text-muted-foreground'
          )}
        >
          {tagCountsLabel(item)}
        </span>
      </span>
      <span className='flex min-w-0 flex-wrap items-center gap-1 lg:shrink-0'>
        {similarName && (
          <span className={cn(PILL, 'max-w-48', pillTone)}>
            <span className='truncate'>似たタグ：{similarName}</span>
          </span>
        )}
        <PlatformPills
          ids={item.platformIds}
          platformNames={platformNames}
          limit={SITES_SHOWN}
          className={pillTone}
        />
      </span>
    </span>
  );
}
