import { Bookmark, SkipBack, SkipForward, X } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import { useIsMobileLayout } from '../../hooks/useIsMobileLayout';
import { nextPreviewLabel, playbackProgressLabel } from '../../utils/bookmarkListPlayback';
import type { PlaybackStep } from '../../utils/bookmarkListPlayback';
import { KIND_LABEL, type BookmarkListKindFilter } from './bookmarkListEntry';
import { KIND_ICON } from './bookmarkListKindMeta';

interface Props {
  listName: string;
  filter: BookmarkListKindFilter;
  index: number;
  total: number;
  nextStep: PlaybackStep | null;
  onPrev: () => void;
  onNext: () => void;
  onEnd: () => void;
  /** false の間は隠す（ビューアーのバーと同期させる） */
  visible?: boolean;
  /** 上端の位置（CSS の top）。ビューアーの上部バーと重ねないために呼び出し側が渡す */
  top?: string;
}

interface ButtonsProps {
  iconClass: string;
  prevDisabled: boolean;
  onPrev: () => void;
  onNext: () => void;
}

function SkipButtons({ iconClass, prevDisabled, onPrev, onNext }: ButtonsProps) {
  return (
    <>
      <Button
        variant='ghost'
        size='icon-sm'
        aria-label='前の項目'
        disabled={prevDisabled}
        onClick={onPrev}
      >
        <SkipBack className={iconClass} />
      </Button>
      <Button variant='ghost' size='icon-sm' aria-label='次の項目' onClick={onNext}>
        <SkipForward className={iconClass} />
      </Button>
    </>
  );
}

/**
 * 連続再生の帯。ビューアーの上端に浮く（PC: 中央 720px / SP: 左右 8px）。
 * 高さ（h-11 / h-12）を変えたら bookmarkListBandLayout.ts の値も合わせる（音声ビューアーが下げる量）
 */
export function BookmarkListPlaybackBand(props: Props) {
  const {
    listName,
    filter,
    index,
    total,
    nextStep,
    onPrev,
    onNext,
    onEnd,
    visible = true,
    top
  } = props;
  const style = top ? { top } : undefined;
  const mobile = useIsMobileLayout();
  const KindIcon = filter === 'all' ? null : KIND_ICON[filter];
  const endButton = (
    <Button variant='ghost' size='icon-sm' aria-label='連続再生を終える' onClick={onEnd}>
      <X className={mobile ? 'size-3.5' : 'size-4'} />
    </Button>
  );
  const skip = (
    <SkipButtons
      iconClass={mobile ? 'size-3.5' : 'size-4'}
      prevDisabled={index === 0}
      onPrev={onPrev}
      onNext={onNext}
    />
  );
  const base = cn(
    'fixed z-[65] flex items-center border bg-card text-card-foreground shadow-sm transition-opacity',
    !visible && 'pointer-events-none opacity-0'
  );

  if (mobile) {
    return (
      <div
        role='region'
        aria-label='連続再生'
        style={style}
        className={cn(
          base,
          'inset-x-2 top-[calc(env(safe-area-inset-top)+8px)] h-11 gap-1 rounded-xl py-0 pr-1 pl-3'
        )}
      >
        {KindIcon && <KindIcon className='size-4 shrink-0 text-muted-foreground' />}
        <span className='min-w-0 flex-1 truncate text-[13px]'>{listName}</span>
        <span className='text-xs whitespace-nowrap tabular-nums'>
          {playbackProgressLabel(filter, index, total, true)}
        </span>
        {skip}
        {endButton}
      </div>
    );
  }

  return (
    <div
      role='region'
      aria-label='連続再生'
      style={style}
      className={cn(
        base,
        'top-[calc(env(safe-area-inset-top)+12px)] left-1/2 h-12 w-[720px] max-w-[calc(100vw-32px)] -translate-x-1/2 gap-2 rounded-xl py-0 pr-2 pl-3.5'
      )}
    >
      <Bookmark className='size-4 shrink-0 text-muted-foreground' />
      <div className='flex w-[150px] shrink-0 flex-col leading-tight'>
        <span className='truncate text-[13px]'>{listName}</span>
        <span className='text-[11px] text-muted-foreground'>全 {total} 件</span>
      </div>
      <span className='inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs'>
        {KindIcon && <KindIcon className='size-3' />}
        {filter !== 'all' && <span>{KIND_LABEL[filter]}のみ</span>}
        <b className='font-semibold tabular-nums'>{`${index + 1} / ${total}`}</b>
      </span>
      {skip}
      <span className='h-6 w-px shrink-0 bg-border' aria-hidden />
      <span className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
        {nextPreviewLabel(nextStep)}
      </span>
      {endButton}
    </div>
  );
}
