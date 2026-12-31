import { memo } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { SquareThumb } from '@/components/common/SquareThumb';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import type { FolderImportItemDto } from '@/types/folderImport';
import {
  importFilesLabel,
  importItemDestination,
  importItemSummary,
  isTargetedItem,
  matchRowId,
  toggleActionOf
} from '@/utils/folderImport/importItemView';
import { workSummary } from '@/utils/folderImport/workView';
import { ImportItemBadge } from '../ImportItemBadge';

interface Props {
  item: FolderImportItemDto;
  selected: boolean;
  /** 「新規登録へ回す」ために選んでいる */
  picked: boolean;
  /** SP。2 段組みにして、行末に「›」を出す */
  narrow: boolean;
  onSelect: (item: FolderImportItemDto) => void;
  onToggle: (item: FolderImportItemDto) => void;
}

/** 一覧の 1 行。左が元のファイル、右が取り込む先。高さは仮想スクロールのため固定 */
export const MatchRow = memo(function MatchRow({
  item,
  selected,
  picked,
  narrow,
  onSelect,
  onToggle
}: Props) {
  const destination = importItemDestination(item);
  const work = item.work.length > 0 ? workSummary(item) : null;
  const title = work?.title ?? item.name;
  const titleTone = work?.isWarning ? 'text-warning' : undefined;
  const isToggleable = toggleActionOf(item) !== null;
  const destinationTone = destination.isEmpty ? 'text-muted-foreground' : undefined;
  return (
    <div
      id={matchRowId(item.id)}
      role='option'
      aria-selected={selected}
      onClick={() => onSelect(item)}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-lg px-2',
        narrow ? 'h-20' : 'h-14',
        selected ? 'bg-primary-soft' : 'hover:bg-accent'
      )}
    >
      <div onClick={(e) => e.stopPropagation()} className='flex w-4.5 shrink-0'>
        {isToggleable && (
          <Checkbox
            // 選んだ行の面と枠の色が近く、空の四角が見えなくなる
            className={cn('size-4.5', selected && 'border-muted-foreground')}
            checked={isTargetedItem(item) || picked}
            onCheckedChange={() => onToggle(item)}
            aria-label={`${work === null ? item.name : destination.title}を選ぶ`}
          />
        )}
      </div>
      {narrow ? (
        <>
          <div className='min-w-0 flex-1'>
            <p className={cn('truncate text-sm font-semibold', titleTone)}>{title}</p>
            <p className={cn('truncate text-xs font-medium', destinationTone)}>
              → {destination.title}
            </p>
            <div className='mt-1 flex items-center gap-2'>
              <ImportItemBadge item={item} />
              <span className='truncate text-xs font-medium text-muted-foreground'>
                {work?.detail ?? importFilesLabel(item.fileCount, item.totalBytes)}
              </span>
            </div>
          </div>
          <ChevronRight size={16} aria-hidden className='shrink-0 text-muted-foreground' />
        </>
      ) : (
        <>
          <div className='min-w-0 flex-1'>
            <p className={cn('truncate text-sm font-semibold', titleTone)}>{title}</p>
            <p className='truncate text-xs font-medium text-muted-foreground'>
              {work?.detail ?? importItemSummary(item)}
            </p>
          </div>
          <ArrowRight size={16} aria-hidden className='shrink-0 text-muted-foreground' />
          <div className='flex min-w-0 flex-1 items-center gap-3'>
            <SquareThumb
              src={destination.thumbnailUrl}
              alt=''
              className='size-10 shrink-0 rounded-sm'
              iconSize={16}
            />
            <div className='min-w-0 flex-1'>
              <p className={cn('truncate text-sm font-semibold', destinationTone)}>
                {destination.title}
              </p>
              {destination.detail !== null && (
                <p className='truncate text-xs font-medium text-muted-foreground'>
                  {destination.detail}
                </p>
              )}
            </div>
          </div>
          <div className='flex w-32 shrink-0 justify-end'>
            <ImportItemBadge item={item} />
          </div>
        </>
      )}
    </div>
  );
});
