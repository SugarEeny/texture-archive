import { MarqueeText } from '../common/MarqueeText';
import { useMemo } from 'react';
import { Trash2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { formatMs } from '../../utils/progressLabel';
import { SquareThumb } from '../common/SquareThumb';
import { Tag } from '../common/Tag';
import { SwipeActionRow, type SwipeAction } from '../common/SwipeActionRow';
import { NowPlayingIcon } from '../queue/NowPlayingIcon';
import { audioTrackTitle, audioTrackArtist } from '../../utils/audioTrackLabel';
import { FLOATING_HOVER, FLOATING_TEXT_MUTED } from '../viewer/floatingMenuStyles';
import type { AudioQueueItem } from '../../utils/audioQueue';

export interface QueueTrackRowProps {
  item: AudioQueueItem;
  index: number;
  isActive: boolean;
  /** 複数作品混在キューか（true: 作品サムネ + 副行に作品名） */
  isMixed: boolean;
  /** キュー内でアーティストが割れているときだけ副行に出す（単一作品時） */
  showTrackArtist: boolean;
  /** 置かれる面。ビューアーの固定色面（neutral）か、アプリの popover 面か */
  surface: 'floating' | 'popover';
  onPlayAt: (index: number) => void;
  /** キューから外す。無ければ × を出さない */
  onRemove?: (index: number) => void;
}

/**
 * ミニプレイヤーのトラック一覧ポップオーバー内の1行。
 *
 * `QueueRow`（プレイリスト用）は useSortable を無条件に呼ぶため
 * ここでは流用せず、見た目の規則（選択色・トークン・× の出し方）だけを揃えた専用実装にする。
 *
 * 行の枠は SwipeActionRow で、再生するボタンと × を兄弟に並べる（ボタンの中にボタンを入れない）。
 * 選択色・ホバー色は枠に付け、× の上でも行全体が色づくようにする。
 * タッチ端末では × を隠し、左スワイプで出る削除ボタンで外す（引ききりの即削除は付けない）。
 */
export function QueueTrackRow({
  item,
  index,
  isActive,
  isMixed,
  showTrackArtist,
  surface,
  onPlayAt,
  onRemove
}: QueueTrackRowProps) {
  const artist = showTrackArtist ? audioTrackArtist(item) : null;
  const missing = item.missing === true;
  const mutedText = surface === 'floating' ? FLOATING_TEXT_MUTED : 'text-muted-foreground';
  const title = audioTrackTitle(item);
  // SwipeActionRow の memo を効かせるため useMemo する。onRemove が無ければスワイプしない
  const swipeActions = useMemo<SwipeAction[]>(
    () =>
      onRemove
        ? [
            {
              key: 'remove',
              icon: Trash2,
              label: `キューから削除 ${title}`,
              tone: 'destructive',
              onSelect: () => onRemove(index)
            }
          ]
        : [],
    [onRemove, title, index]
  );

  // 外側の div は QueueList の scrollIntoView（data-active）と MarqueeText のホバー範囲の目印だけ
  return (
    <div data-active={isActive || undefined} data-marquee-hover>
      <SwipeActionRow
        data-testid='mini-queue-row'
        actions={swipeActions}
        stripClassName='-my-2 -mr-3 rounded-r-xl'
        className={cn(
          'group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200',
          surface === 'floating' ? FLOATING_HOVER : 'hover:bg-accent',
          isActive && !missing && 'bg-primary-soft text-primary'
        )}
      >
        <button
          type='button'
          data-testid='mini-queue-row-play'
          aria-current={isActive ? 'true' : undefined}
          aria-disabled={missing ? 'true' : undefined}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-3 text-left',
            // 欠番は沈めるが × には掛けない（壊れた項目を外す手段を残す）
            missing ? 'cursor-default opacity-45' : 'cursor-pointer'
          )}
          onClick={missing ? undefined : () => onPlayAt(index)}
        >
          {isMixed ? (
            <span data-testid='mini-queue-row-thumb' className='size-10 shrink-0'>
              <SquareThumb
                src={item.thumbnailUrl}
                alt=''
                contentTypeId={item.kind}
                iconSize={20}
                className='rounded-sm'
              />
            </span>
          ) : (
            <span className={cn('w-7 shrink-0 text-right tabular-nums', mutedText)}>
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
              className={cn(isActive && 'font-medium')}
            />
            {(isMixed || artist) && (
              <MarqueeText
                text={(isMixed ? item.contentTitle : artist) ?? ''}
                mode={isActive ? 'loop' : 'hover'}
                className={cn('text-xs', mutedText)}
              />
            )}
          </span>
          {isMixed && isActive && (
            <NowPlayingIcon kind={item.kind} className='size-4 shrink-0 text-primary' />
          )}
          {missing && <Tag>欠番</Tag>}
          <span
            className={cn(
              'shrink-0 text-xs tabular-nums',
              mutedText,
              // × を重ねる行では、ホバー / × のフォーカスで長さを隠して入れ替える。
              // min-w-6 は長さが無い行でも × の場所を空けておくため
              onRemove &&
                'min-w-6 text-right group-hover:invisible group-has-[[data-queue-remove]:focus-visible]:invisible'
            )}
          >
            {item.durationMs != null ? formatMs(item.durationMs) : ''}
          </span>
        </button>
        {onRemove && (
          <button
            type='button'
            aria-label='キューから削除'
            data-queue-remove=''
            className={cn(
              // 専用の列は作らず、行の右端＝長さの位置に重ねる（right-2 で長さの右端に寄せる）。
              // PC はホバー / フォーカスで出す。タッチ端末では隠す（透明のまま押せて誤タップで消えるため）
              'absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden',
              mutedText,
              surface === 'floating'
                ? 'hover:text-neutral-900 dark:hover:text-white'
                : 'hover:text-foreground'
            )}
            onClick={() => onRemove(index)}
          >
            <X className='size-4' />
          </button>
        )}
      </SwipeActionRow>
    </div>
  );
}
