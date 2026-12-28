import { memo } from 'react';
import { AudioLines, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ViewerBookmarkRowMeta } from '../list/ViewerBookmarkRowMeta';
import { AudioBookmarkPlayButton } from './AudioBookmarkPlayButton';
import type { BookmarkEntry } from '../list/bookmarkEntry';

interface Props {
  entry: BookmarkEntry;
  selected: boolean;
  /** 今の再生位置に当たる行 */
  current: boolean;
  onSelect: (id: number) => void;
  onPlay: (entry: BookmarkEntry) => void;
}

const CURRENT_BADGE = (
  <>
    <AudioLines className='size-3.5' aria-hidden />
    再生中
  </>
);

/**
 * 音声のしおり一覧の 1 行。「▶（再生）」と「残り全体（選択）」を兄弟のボタンに置く
 * （button の入れ子を作らない）。PC = 60px / SP（@max-3xl）= 64px・右端に「›」。
 */
export const AudioBookmarkListRow = memo(function AudioBookmarkListRow({
  entry,
  selected,
  current,
  onSelect,
  onPlay
}: Props) {
  return (
    <li
      data-bookmark-id={entry.id}
      data-current={current || undefined}
      className={cn(
        'flex h-15 items-center gap-3 border-b border-border px-4 @max-3xl:h-16 @max-3xl:gap-2 @max-3xl:pr-3 @max-3xl:pl-2',
        selected ? 'bg-primary-soft' : 'hover:bg-accent'
      )}
    >
      <AudioBookmarkPlayButton entry={entry} playing={current} onPlay={onPlay} />
      <button
        type='button'
        aria-pressed={selected}
        aria-label={`${entry.label} を選ぶ`}
        onClick={() => onSelect(entry.id)}
        className='flex h-full min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
      >
        <ViewerBookmarkRowMeta
          entry={entry}
          selected={selected}
          current={current}
          maxTags={1}
          narrowTags='first'
          currentBadge={CURRENT_BADGE}
        />
        <ChevronRight
          aria-hidden
          className='hidden size-4 shrink-0 text-muted-foreground @max-3xl:block'
        />
      </button>
    </li>
  );
});
