import { MarqueeText } from '../../common/MarqueeText';
import { memo } from 'react';
import { Music } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AudioTrackBookmarkToggle } from './AudioTrackBookmarkToggle';

export interface AudioNowPlayingCardProps {
  /** stack = PC の縦積み / row = SP の横並び */
  variant: 'stack' | 'row';
  /** ループ中など。row のジャケットを 112px → 64px に縮める */
  compact?: boolean;
  artworkUrl: string | null;
  position: { index: number; total: number } | null;
  title: string;
  workTitle: string;
  circle?: string | null;
  next?: { title: string; durationLabel: string } | null;
  trackBookmarkCount: number;
  bookmarked: boolean;
  busy: boolean;
  /** 無ければトグルを出さない（他作品の再生中など） */
  onToggleBookmark?: () => void;
}

function Artwork({
  url,
  position,
  className
}: {
  url: string | null;
  position: AudioNowPlayingCardProps['position'];
  className: string;
}) {
  return (
    <div
      data-testid='now-playing-art-box'
      className={cn(
        'relative aspect-square shrink-0 overflow-hidden rounded-lg bg-muted',
        className
      )}
    >
      {url ? (
        <img
          data-testid='now-playing-art'
          src={url}
          alt=''
          className='size-full object-contain'
          draggable={false}
        />
      ) : (
        <div
          data-testid='now-playing-art-placeholder'
          className='flex size-full items-center justify-center text-muted-foreground'
        >
          <Music className='size-1/3' aria-hidden />
        </div>
      )}
      {position && (
        <span className='absolute bottom-2 left-2 rounded-sm bg-on-art-scrim px-1.5 py-0.5 text-xs tabular-nums text-on-art-fg'>
          {position.index + 1} / {position.total}
        </span>
      )}
    </div>
  );
}

function BookmarkCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return <span className='text-xs text-muted-foreground'>この曲のブックマーク {count} 件</span>;
}

function NextTrack({ next }: { next: NonNullable<AudioNowPlayingCardProps['next']> }) {
  return (
    <div className='flex w-full max-w-[min(24rem,max(8rem,calc(100dvh-29rem)))] items-center gap-3 self-center border-t border-border pt-3'>
      <span className='text-xs text-muted-foreground'>次の曲</span>
      <span className='min-w-0 flex-1 truncate text-sm'>{next.title}</span>
      <span className='text-xs tabular-nums text-muted-foreground'>{next.durationLabel}</span>
    </div>
  );
}

function StackCard(props: AudioNowPlayingCardProps) {
  const { title, workTitle, circle, next, bookmarked, busy, onToggleBookmark } = props;
  return (
    <>
      <p className='text-center text-xs text-muted-foreground'>再生中</p>
      <Artwork
        url={props.artworkUrl}
        position={props.position}
        // 高さの低い画面でも次の曲まで収まるよう、ジャケットは画面の高さでも頭打ちにする（29rem = ヘッダー・再生バー・カードの文字の段の合計の目安）
        className='w-full max-w-[min(24rem,max(8rem,calc(100dvh-29rem)))] self-center'
      />
      <div className='text-center'>
        <MarqueeText as='p' text={title} className='text-lg font-semibold' />
        <MarqueeText
          as='p'
          text={workTitle}
          className='text-sm text-muted-foreground'
          wrapperClassName='mt-1'
        />
        {circle && (
          <MarqueeText
            as='p'
            text={`サークル ${circle}`}
            className='text-xs text-muted-foreground'
            wrapperClassName='mt-0.5'
          />
        )}
      </div>
      <div className='flex items-center justify-center gap-3'>
        {onToggleBookmark && (
          <AudioTrackBookmarkToggle
            variant='labeled'
            pressed={bookmarked}
            busy={busy}
            onToggle={onToggleBookmark}
          />
        )}
        <BookmarkCount count={props.trackBookmarkCount} />
      </div>
      {next && <NextTrack next={next} />}
    </>
  );
}

function RowCard(props: AudioNowPlayingCardProps) {
  const { title, circle, next, bookmarked, busy, onToggleBookmark } = props;
  const sub = [circle, next ? `次 ${next.title}` : null].filter(Boolean).join(' · ');
  return (
    <>
      <Artwork
        url={props.artworkUrl}
        position={props.position}
        className={props.compact ? 'size-16' : 'size-28'}
      />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <MarqueeText as='p' text={title} className='text-base font-semibold' />
        {sub && <MarqueeText as='p' text={sub} className='text-xs text-muted-foreground' />}
        <BookmarkCount count={props.trackBookmarkCount} />
      </div>
      {onToggleBookmark && (
        <AudioTrackBookmarkToggle
          variant='icon'
          pressed={bookmarked}
          busy={busy}
          onToggle={onToggleBookmark}
        />
      )}
    </>
  );
}

/** 再生中の曲のカード（PC: 左パネルの縦積み / SP: 上部の横並び）。再生位置は受けない */
export const AudioNowPlayingCard = memo(function AudioNowPlayingCard(
  props: AudioNowPlayingCardProps
) {
  const isRow = props.variant === 'row';
  return (
    <div
      className={cn(
        'flex',
        isRow ? 'items-center gap-4 px-4 py-5' : 'w-full flex-col items-stretch gap-5 px-14 py-8'
      )}
    >
      {isRow ? <RowCard {...props} /> : <StackCard {...props} />}
    </div>
  );
});
