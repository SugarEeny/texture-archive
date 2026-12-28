import { memo } from 'react';
import { ChevronRight } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { SquareThumb } from '../common/SquareThumb';
import { cn } from '../../lib/utils';
import { collectedTitleOf } from '../../utils/collected/collectedRoutes';
import { collectedRowFileBadges } from '../../utils/collected/collectedFileSetGroupView';
import { CollectedFileBadges } from './CollectedFileBadge';
import { PlatformProvisionalBadge } from '../PlatformProvisionalBadge';
import { CollectedStatusBadge } from './CollectedStatusBadge';
import type { CollectedItem } from '../../services/api/inboxApi';

interface Props {
  item: CollectedItem;
  selected: boolean;
  onSelect: (item: CollectedItem) => void;
  /** 選択モード中だけ左にチェック列を出す。既定 false（普段は列ごと無い） */
  selectionActive?: boolean;
  checked?: boolean;
  onToggle?: (item: CollectedItem) => void;
  /** SP のマスター→ディテール導線であることを示す「›」。既定 false（PC は出さない） */
  showChevron?: boolean;
}

/** ISO 8601 → 「MM/DD HH:mm」。行の高さが 56px 固定のため年は出さない（formatters.ts は変更しない） */
function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 採録一覧の1行。高さ56px固定（仮想化のため測定を安定させる）。
 * 行内の操作ボタン（「作品を作る」「既存作品へ」）は持たない — 右パネルへ移った
 */
export const CollectedRow = memo(function CollectedRow({
  item,
  selected,
  onSelect,
  selectionActive = false,
  checked = false,
  onToggle,
  showChevron = false
}: Props) {
  return (
    <div
      id={`collected-row-${item.id}`}
      role='option'
      aria-selected={selected}
      onClick={() => onSelect(item)}
      className={cn(
        '@container flex h-14 cursor-pointer items-center gap-3 rounded-lg px-2',
        selected ? 'bg-primary-soft' : 'hover:bg-accent'
      )}
    >
      {selectionActive && (
        <div onClick={(e) => e.stopPropagation()} className='shrink-0'>
          <Checkbox
            className='size-4.5'
            checked={checked}
            onCheckedChange={() => onToggle?.(item)}
            aria-label={`${collectedTitleOf(item)}を選択`}
          />
        </div>
      )}
      <SquareThumb
        src={item.thumbnailUrl}
        alt={collectedTitleOf(item)}
        className='size-10 shrink-0 rounded-sm'
        iconSize={16}
      />
      <div className='min-w-0 flex-1'>
        <p className={cn('truncate text-sm font-semibold', selected && 'text-primary')}>
          {collectedTitleOf(item)}
        </p>
        <p className='truncate text-xs font-medium tabular-nums text-muted-foreground'>
          {item.platform} · {item.externalId} · {formatShortDateTime(item.collectedAt)}
        </p>
      </div>
      <div className='flex shrink-0 flex-wrap items-center justify-end gap-1'>
        {item.platformProvisional && <PlatformProvisionalBadge />}
        <CollectedFileBadges badges={collectedRowFileBadges(item.fileSetGroups)} />
        <CollectedStatusBadge item={item} />
      </div>
      {showChevron && (
        <ChevronRight
          size={16}
          aria-hidden='true'
          className={cn('shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
        />
      )}
    </div>
  );
});
