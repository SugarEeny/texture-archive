import { MarqueeText } from '../common/MarqueeText';
import { memo, useMemo, type MouseEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Bookmark, GripVertical, Trash2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatMs } from '../../utils/progressLabel';
import { SquareThumb } from '../common/SquareThumb';
import { Tag } from '../common/Tag';
import { SwipeActionRow, type SwipeAction } from '../common/SwipeActionRow';
import { NowPlayingIcon } from './NowPlayingIcon';
import { audioTrackTitle, audioTrackArtist } from '../../utils/audioTrackLabel';
import { queueRowId, type AudioQueueItem } from '../../utils/audioQueue';

export interface QueueRowProps {
  item: AudioQueueItem;
  index: number;
  isActive: boolean;
  /**
   * 複数作品混在キューか。**見せ方だけ**を決める（true: 作品サムネ + 作品名を出す）。
   * ドラッグ可否とは切り離してある — プレイリストでは1作品の曲でも並べ替えたいため。
   */
  isMixed: boolean;
  /** 並べ替えを許すか。既定 true（単一作品でも並べ替えられる） */
  sortable?: boolean;
  /** キュー内でアーティストが割れている（コンピレーション等）ときだけ副行に出す */
  showTrackArtist?: boolean;
  onPlayAt: (index: number) => void;
  onRemove: (index: number) => void;
  /** 行の data-testid。音声ビューアーの既存テストが 'audio-queue-row' を見ている */
  testId?: string;
  /** 曲ブックマーク済みの fileIndex。印欄は bookmarkContentId と onToggleBookmark が揃った行にだけ出る */
  bookmarkedFileIndexes?: ReadonlySet<number>;
  /** 印を出す対象の作品。item.contentId がこれと等しい行だけ印欄を出す */
  bookmarkContentId?: number;
  onToggleBookmark?: (fileIndex: number) => void;
}

/**
 * memo 化している。音声ビューアーは timeupdate（約 4Hz）で親が再描画されるため、
 * props が変わらない行は描き直さない。useSortable は context 購読なので、
 * ドラッグ中の transform 更新は memo に止められず行へ届く。
 */
export const QueueRow = memo(function QueueRow({
  item,
  index,
  isActive,
  isMixed,
  sortable = true,
  showTrackArtist = false,
  onPlayAt,
  onRemove,
  testId = 'queue-row',
  bookmarkedFileIndexes,
  bookmarkContentId,
  onToggleBookmark
}: QueueRowProps) {
  const showBookmark = onToggleBookmark != null && item.contentId === bookmarkContentId;
  const handleToggleBookmark = (e: MouseEvent) => {
    e.stopPropagation();
    onToggleBookmark?.(item.fileIndex);
  };
  const bookmarked = bookmarkedFileIndexes?.has(item.fileIndex) === true;
  const artist = showTrackArtist ? audioTrackArtist(item) : null;
  const title = audioTrackTitle(item);
  // タッチ端末の左スワイプで出す削除ボタン。SwipeActionRow の memo を効かせるため useMemo する。
  // 引ききりでの即削除は付けない（キューの削除は取り消せないため。ファイル行と同じ基準）
  const swipeActions = useMemo<SwipeAction[]>(
    () => [
      {
        key: 'remove',
        icon: Trash2,
        label: `キューから削除 ${title}`,
        tone: 'destructive',
        onSelect: () => onRemove(index)
      }
    ],
    [title, onRemove, index]
  );
  // 指し先が見つからない項目。**再生はできないが行は残す**（ユーザーが自分で外せるように）
  const missing = item.missing === true;
  // フックは常時呼び（Rules of Hooks）、許可されていなければ disabled にする
  // 戻り値を分割代入で受けるのは react-hooks/refs 対策。オブジェクトのまま
  // `sortable.transform` のように読むと、setNodeRef（ref）を内包しているせいで
  // 全プロパティアクセスが「レンダー中の ref 参照」として連鎖誤検知される
  // （src/components/viewer/** は scoped off だが、ここは対象外）
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: queueRowId(item),
    disabled: !sortable
  });

  // 外側の div は並べ替え（ref / transform）だけを受け持ち、行の見た目とクリックは
  // 内側の SwipeActionRow に置く（タッチ端末ではこちらが左スワイプを受ける）
  return (
    <div
      ref={setNodeRef}
      data-marquee-hover
      style={{
        transform: CSS.Transform.toString(transform),
        transition
      }}
      className={cn(isDragging && 'relative z-10')}
    >
      <SwipeActionRow
        data-testid={testId}
        actions={swipeActions}
        stripClassName='-my-2 -mr-3 rounded-r-xl'
        className={cn(
          'group flex select-none items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-200 hover:bg-accent',
          // 欠番は色を変えず沈める（design_system §1.3: 状態を色で示さない）。
          // pointer-events は行全体に掛けない — 掛けると削除ボタンまで押せなくなり、
          // 壊れた項目をキューから外す手段が無くなる
          missing ? 'cursor-default opacity-45' : 'cursor-pointer',
          isActive && !missing && 'bg-primary-soft text-primary',
          isDragging && 'opacity-80 shadow-lg'
        )}
        onClick={missing ? undefined : () => onPlayAt(index)}
      >
        {isMixed ? (
          <span data-testid='queue-row-thumb' className='size-10 shrink-0'>
            <SquareThumb
              src={item.thumbnailUrl}
              alt=''
              contentTypeId={item.kind}
              iconSize={20}
              className='rounded-sm'
            />
          </span>
        ) : (
          <span className='w-7 shrink-0 text-right text-sm tabular-nums text-muted-foreground'>
            {isActive ? (
              <NowPlayingIcon kind={item.kind} className='ml-auto size-4 text-primary' />
            ) : (
              index + 1
            )}
          </span>
        )}
        <span className='min-w-0 flex-1'>
          <MarqueeText
            text={title}
            mode={isActive ? 'loop' : 'hover'}
            className={cn('text-sm', isActive && 'font-medium')}
          />
          {(isMixed || artist) && (
            <MarqueeText
              text={(isMixed ? item.contentTitle : artist) ?? ''}
              mode={isActive ? 'loop' : 'hover'}
              className='text-xs text-muted-foreground'
            />
          )}
        </span>
        {isMixed && isActive && (
          <NowPlayingIcon kind={item.kind} className='size-4 shrink-0 text-primary' />
        )}
        {missing && <Tag>欠番</Tag>}
        {showBookmark && (
          <button
            type='button'
            aria-label={bookmarked ? 'この曲のブックマークを外す' : 'この曲をブックマーク'}
            aria-pressed={bookmarked}
            className={cn(
              'shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground',
              // 未済は PC のホバー / フォーカス時だけ出す。タッチ端末では出さない
              !bookmarked &&
                'hidden focus-visible:inline-flex [@media(hover:hover)]:inline-flex [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100'
            )}
            onClick={handleToggleBookmark}
          >
            <Bookmark className={cn('size-3.5', bookmarked && 'fill-current text-primary')} />
          </button>
        )}
        <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>
          {item.durationMs != null ? formatMs(item.durationMs) : ''}
        </span>
        <button
          type='button'
          aria-label='キューから削除'
          // タッチ端末では隠す（透明のまま押せて誤タップで消えるため）。削除は左スワイプで行う
          className='shrink-0 rounded-sm p-1 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden'
          onClick={(e) => {
            e.stopPropagation();
            onRemove(index);
          }}
        >
          <X className='size-4' />
        </button>
        {sortable && (
          <button
            type='button'
            aria-label='並べ替え'
            // 長押しで並べ替えを始める指を、行のスワイプ / タブ切り替えに取られないようにする
            data-no-tab-swipe=''
            className='shrink-0 cursor-grab touch-none rounded-sm p-1 text-muted-foreground active:cursor-grabbing'
            onClick={(e) => e.stopPropagation()}
            {...attributes}
            {...listeners}
          >
            <GripVertical className='size-4' />
          </button>
        )}
      </SwipeActionRow>
    </div>
  );
});
