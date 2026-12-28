import { AudioLines, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BookmarkEntry } from '../list/bookmarkEntry';

interface Props {
  entry: BookmarkEntry;
  /** 今鳴っている行（枠と文字を primary にしてアイコンを波形に替える） */
  playing: boolean;
  onPlay: (entry: BookmarkEntry) => void;
}

/** 行の「再生」ボタン。40px 正方形（SP は 44px）。押すとそのしおりから再生する。 */
export function AudioBookmarkPlayButton({ entry, playing, onPlay }: Props) {
  const Icon = playing ? AudioLines : Play;
  return (
    <button
      type='button'
      aria-label={entry.isWholeTrack ? entry.gotoLabel : `${entry.label} から再生`}
      onClick={() => onPlay(entry)}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-lg border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 @max-3xl:size-11',
        playing
          ? 'border-primary bg-card text-primary'
          : 'border-border bg-muted text-foreground hover:bg-accent'
      )}
    >
      <Icon aria-hidden className='size-4' />
    </button>
  );
}
