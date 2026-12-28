import { createElement } from 'react';
import { ChevronDown, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import {
  KIND_LABEL,
  type BookmarkListKind,
  type BookmarkListKindFilter,
  type KindCounts
} from './bookmarkListEntry';
import { KIND_ICON } from './bookmarkListKindMeta';

const KINDS: BookmarkListKind[] = ['video', 'audio', 'image', 'document'];

interface Props {
  counts: KindCounts;
  /** いまのチップ。all 以外は ▾ を無効にする */
  filter: BookmarkListKindFilter;
  onPlay: (kind: BookmarkListKindFilter) => void;
}

/** 先頭から再生 + ▾（再生する種類）のスプリットボタン。絞り込み中は ▾ を無効にする */
export function BookmarkListPlaySplit({ counts, filter, onPlay }: Props) {
  const filtered = filter !== 'all';
  const visible = counts[filter];
  return (
    <div className='flex shrink-0 items-center gap-px @max-3xl:flex-1'>
      <Button
        type='button'
        disabled={visible === 0}
        className='rounded-r-none @max-3xl:flex-1'
        onClick={() => onPlay(filter)}
      >
        <Play />
        {filtered ? `表示中の ${visible} 件を再生` : '先頭から再生'}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type='button'
            size='icon'
            aria-label='再生する種類'
            disabled={filtered || counts.all === 0}
            className='w-8 rounded-l-none'
          >
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-65'>
          <DropdownMenuLabel>再生する種類</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onPlay('all')}>
            <span className='flex-1'>すべて</span>
            <span className='text-[11px] text-muted-foreground tabular-nums'>{counts.all} 件</span>
          </DropdownMenuItem>
          {KINDS.map((kind) => (
            <DropdownMenuItem
              key={kind}
              disabled={counts[kind] === 0}
              onSelect={() => onPlay(kind)}
            >
              {createElement(KIND_ICON[kind], { className: 'size-4' })}
              <span className='flex-1'>{KIND_LABEL[kind]}だけ</span>
              <span className='text-[11px] text-muted-foreground tabular-nums'>
                {counts[kind]} 件
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <p className='px-2 py-1.5 text-xs text-muted-foreground'>
            並び順はそのまま、選んだ種類の項目だけを順に再生します。
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
