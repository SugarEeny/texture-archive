import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AudioBookmarkFilter } from './audioBookmarkFilter';

interface Props {
  counts: { all: number; track: number; position: number };
  value: AudioBookmarkFilter;
  onChange: (filter: AudioBookmarkFilter) => void;
}

/** 曲単体の読み上げ名 / title（見た目はアイコンのみ） */
const TRACK_NAME = '曲のブックマーク';

/** 一覧の帯の左側。「すべて N / [ブックマーク] N / 位置・区間 N」の絞り込み。 */
export function AudioBookmarkFilterBar({ counts, value, onChange }: Props) {
  const item = (
    key: AudioBookmarkFilter,
    count: number,
    content: React.ReactNode,
    name: string
  ) => (
    <Button
      type='button'
      variant='ghost'
      size='sm'
      aria-pressed={value === key}
      aria-label={`${name} ${count}`}
      title={key === 'track' ? TRACK_NAME : undefined}
      className={cn(
        'h-7.5 gap-1 px-2 text-xs',
        value === key ? 'bg-primary-soft text-primary' : 'text-muted-foreground'
      )}
      onClick={() => onChange(key)}
    >
      {content}
      <span className='tabular-nums'>{count}</span>
    </Button>
  );
  return (
    <div className='flex items-center gap-1'>
      {item('all', counts.all, 'すべて', 'すべて')}
      {item('track', counts.track, <Bookmark aria-hidden />, TRACK_NAME)}
      {item('position', counts.position, '位置・区間', '位置・区間')}
    </div>
  );
}
