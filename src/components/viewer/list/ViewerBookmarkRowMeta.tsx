import type { ReactNode } from 'react';
import { Bookmark, MoveHorizontal } from 'lucide-react';
import { StarRating } from '@/components/ui/star-rating';
import { cn } from '@/lib/utils';
import { Tag } from '../../common/Tag';
import type { BookmarkEntry } from './bookmarkEntry';

const DEFAULT_CURRENT_BADGE = (
  <>
    <Bookmark className='size-3.5' aria-hidden />
    表示中
  </>
);

interface Props {
  entry: BookmarkEntry;
  /** 選択中の行はタグの地を面（card）にして、primary-soft の上で沈まないようにする */
  selected: boolean;
  /** 今の表示位置に当たる行（「表示中」の文字ラベル） */
  current: boolean;
  /** 1 段目に出すタグの数（残りは「+N」）。既定 2、音声は一覧が狭いので 1 */
  maxTags?: number;
  /** SP（@max-3xl）でのタグ: hide = 全部隠す（既定）/ first = 最初の 1 つだけ出し「+N」は隠す */
  narrowTags?: 'hide' | 'first';
  /** 現在地の文字ラベルの中身（既定はしおりアイコン +「表示中」。音声は「再生中」） */
  currentBadge?: ReactNode;
}

/**
 * 行の 2 段。1 段目 = ラベル・範囲・評価・タグ・表示中 / 2 段目 = コメント 1 行
 * （entry.track があれば「トラック名 · コメント」）。
 */
export function ViewerBookmarkRowMeta({
  entry,
  selected,
  current,
  maxTags = 2,
  narrowTags = 'hide',
  currentBadge = DEFAULT_CURRENT_BADGE
}: Props) {
  const shownTags = entry.tags.slice(0, maxTags);
  const rest = entry.tags.length - shownTags.length;
  const tagClass = selected ? 'bg-card' : undefined;
  return (
    <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
      <div className='flex h-5.5 min-w-0 items-center gap-2'>
        <span
          className={cn(
            'text-sm font-semibold whitespace-nowrap tabular-nums',
            entry.kind === 'image' ? 'min-w-0 @3xl:min-w-13' : 'min-w-0 @3xl:min-w-30',
            current && 'text-primary'
          )}
        >
          {entry.isWholeTrack ? (
            <Bookmark aria-label={entry.label} role='img' className='size-3.5' />
          ) : (
            entry.label
          )}
        </span>
        {entry.isRange && (
          <MoveHorizontal
            aria-label='範囲'
            role='img'
            className='size-3.5 shrink-0 text-muted-foreground'
          />
        )}
        {entry.score != null && (
          <span className='shrink-0'>
            <StarRating rating={entry.score} readOnly size={11} />
          </span>
        )}
        {shownTags.map((t, i) => (
          <Tag
            key={t.id}
            className={cn((narrowTags === 'hide' || i > 0) && '@max-3xl:hidden', tagClass)}
          >
            {t.title}
          </Tag>
        ))}
        {rest > 0 && <Tag className={cn('@max-3xl:hidden', tagClass)}>+{rest}</Tag>}
        {current && (
          <span className='ml-auto inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold whitespace-nowrap text-primary'>
            {currentBadge}
          </span>
        )}
      </div>
      <div className='h-4 truncate text-xs leading-4 text-muted-foreground'>
        {entry.track
          ? [entry.track.title, entry.comment].filter(Boolean).join(' · ')
          : entry.comment}
      </div>
    </div>
  );
}
