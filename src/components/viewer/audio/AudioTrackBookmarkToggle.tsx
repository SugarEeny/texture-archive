import { memo } from 'react';
import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface AudioTrackBookmarkToggleProps {
  /** labeled = PC（アイコン + 短い文字）/ icon = SP（アイコンのみ・44px） */
  variant: 'labeled' | 'icon';
  pressed: boolean;
  busy: boolean;
  onToggle: () => void;
}

// 背景にジャケットのぼかしを敷くので、地は不透明・枠は muted-foreground で背景との差を 3:1 以上にする。
// outline の dark:bg-input/30・dark:border-input に負けないよう dark: 側も同じ値で上書きする。
// 済でも枠は残す（明るい背景では primary-soft が地とほぼ同じ明るさになり、形が消えるため）
const BASE = 'border-muted-foreground dark:border-muted-foreground';
const UNPRESSED = `${BASE} bg-card dark:bg-card hover:bg-accent dark:hover:bg-accent`;
const PRESSED = `${BASE} bg-primary-soft dark:bg-primary-soft text-primary hover:bg-primary-soft dark:hover:bg-primary-soft hover:text-primary`;

/** 再生中の曲全体をブックマークするトグル（左パネル用） */
export const AudioTrackBookmarkToggle = memo(function AudioTrackBookmarkToggle({
  variant,
  pressed,
  busy,
  onToggle
}: AudioTrackBookmarkToggleProps) {
  const icon = <Bookmark className={cn(pressed && 'fill-current')} aria-hidden />;
  const tone = pressed ? PRESSED : UNPRESSED;
  if (variant === 'icon') {
    return (
      <Button
        type='button'
        variant='outline'
        className={cn('size-11', tone)}
        aria-pressed={pressed}
        aria-label='この曲をブックマーク'
        title='この曲をブックマーク'
        disabled={busy}
        onClick={onToggle}
      >
        {icon}
      </Button>
    );
  }
  return (
    <Button
      type='button'
      variant='outline'
      className={tone}
      aria-pressed={pressed}
      disabled={busy}
      onClick={onToggle}
    >
      {icon}
      {pressed ? 'ブックマーク済み' : 'ブックマーク'}
    </Button>
  );
});
