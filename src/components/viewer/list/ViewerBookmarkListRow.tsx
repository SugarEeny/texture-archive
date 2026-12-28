import { memo } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ViewerBookmarkRowMeta } from './ViewerBookmarkRowMeta';
import { ViewerBookmarkRowThumb } from './ViewerBookmarkRowThumb';
import type { BookmarkEntry } from './bookmarkEntry';

interface Props {
  entry: BookmarkEntry;
  selected: boolean;
  current: boolean;
  /** 行を選ぶ（詳細に出す / SP ではシートを開く） */
  onSelect: (id: number) => void;
  /** サムネを押して移動する */
  onGoto: (entry: BookmarkEntry) => void;
}

/**
 * ブックマーク一覧の 1 行。「サムネのボタン（移動）」と「残り全体のボタン（選択）」を兄弟に置く
 * （button の入れ子を作らない）。選択中は bg-primary-soft、現在地は面ではなく「表示中」の文字。
 * PC = 56px / SP（@max-3xl）= 60px・右端に「›」。currentMs で再描画されないよう memo 化している。
 */
export const ViewerBookmarkListRow = memo(function ViewerBookmarkListRow({
  entry,
  selected,
  current,
  onSelect,
  onGoto
}: Props) {
  return (
    <li
      data-bookmark-id={entry.id}
      data-selected={selected || undefined}
      className={cn(
        'flex h-14 items-center gap-3 border-b border-border px-4 @max-3xl:h-15 @max-3xl:gap-2 @max-3xl:pr-3 @max-3xl:pl-1',
        selected ? 'bg-primary-soft' : 'hover:bg-accent'
      )}
    >
      <ViewerBookmarkRowThumb entry={entry} onGoto={onGoto} />
      <button
        type='button'
        aria-pressed={selected}
        aria-label={`${entry.label} を選ぶ`}
        onClick={() => onSelect(entry.id)}
        className='flex h-full min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
      >
        <ViewerBookmarkRowMeta entry={entry} selected={selected} current={current} />
        <ChevronRight
          aria-hidden
          className='hidden size-4 shrink-0 text-muted-foreground @max-3xl:block'
        />
      </button>
    </li>
  );
});
