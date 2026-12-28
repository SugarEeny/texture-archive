import { ArrowRight } from 'lucide-react';
import { ViewerThumbImage } from '../ViewerThumbImage';
import type { BookmarkEntry } from './bookmarkEntry';

interface Props {
  entry: BookmarkEntry;
  /** 押すとその位置へ移動する（モーダルを閉じるのは呼び出し側） */
  onGoto: (entry: BookmarkEntry) => void;
}

/**
 * 行の「移動」ボタン。サムネそのものがボタンで、押すとページ / 時刻へ移動する。
 * PC = ホバー（hover 可能端末）/ focus-visible で暗幕 + 矢印（吹き出しは下の行に被るので出さない）。
 * SP（@max-3xl）= 押せる範囲 56×60・見た目 44px・右下に常時「移動」の丸印。
 */
export function ViewerBookmarkRowThumb({ entry, onGoto }: Props) {
  const label = `${entry.label} へ移動`;
  return (
    <button
      type='button'
      aria-label={label}
      onClick={() => onGoto(entry)}
      className='group/thumb relative flex size-10 shrink-0 items-center justify-center rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 @max-3xl:h-15 @max-3xl:w-14'
    >
      <ViewerThumbImage
        src={entry.thumbUrl}
        alt=''
        loading='lazy'
        className='size-10 overflow-hidden rounded-sm border border-border bg-muted @max-3xl:size-11'
        imgClassName='size-full object-contain'
        spinnerSize={16}
        spinnerClassName='text-muted-foreground'
      />
      <span
        data-testid='bookmark-thumb-scrim'
        aria-hidden
        className='absolute inset-0 flex items-center justify-center rounded-sm bg-on-art-scrim text-on-art-fg opacity-0 group-focus-visible/thumb:opacity-100 [@media(hover:hover)]:group-hover/thumb:opacity-100 @max-3xl:hidden'
      >
        <ArrowRight className='size-4' />
      </span>
      <span
        data-testid='bookmark-thumb-mark'
        aria-hidden
        className='absolute right-0.75 bottom-1.75 hidden size-4 items-center justify-center rounded-full bg-on-art-scrim text-on-art-fg @max-3xl:flex'
      >
        <ArrowRight className='size-2.5' />
      </span>
    </button>
  );
}
