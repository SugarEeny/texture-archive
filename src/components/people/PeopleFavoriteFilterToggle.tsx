import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  value: boolean;
  onChange: (next: boolean) => void;
}

/**
 * クリエイター / パブリッシャー / シリーズ一覧の「お気に入りのみ」絞り込みトグル。
 * ラベルは狭い画面で display:none になり読み上げからも消えるため、aria-label を常に持たせる。
 */
export function PeopleFavoriteFilterToggle({ value, onChange }: Props) {
  return (
    <button
      type='button'
      aria-label='お気に入りのみ表示'
      aria-pressed={value}
      onClick={() => onChange(!value)}
      className={cn(
        'flex h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-sm transition-colors sm:px-3',
        value
          ? 'bg-primary text-primary-foreground'
          : 'bg-card text-muted-foreground hover:bg-accent'
      )}
    >
      <Star size={15} className={value ? 'fill-current' : 'fill-transparent'} />
      <span className='hidden sm:inline'>お気に入りのみ</span>
    </button>
  );
}
