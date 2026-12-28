import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  isFavorite: boolean;
  /** 反転後の値を受け取る（true = お気に入りに追加） */
  onToggle: (next: boolean) => void;
  size?: number;
  className?: string;
}

/**
 * クリエイター / パブリッシャー / シリーズのお気に入りトグル。
 *
 * 置き場所（PeopleCard / PeopleGalleryCard）は `div role='button'` で、クリックでもキー操作でも
 * 親が詳細ページへ遷移させる。星は「遷移せず切り替えだけ」でなければならないため、
 * click と keydown の**両方**で伝播を止める必要がある。
 * preventDefault は付けない — button のネイティブな Enter/Space → click 変換を残したいため。
 */
export function FavoriteStarButton({ isFavorite, onToggle, size = 18, className }: Props) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.stopPropagation();
  };

  return (
    <button
      type='button'
      aria-pressed={isFavorite}
      aria-label={isFavorite ? 'お気に入りを解除' : 'お気に入りに追加'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(!isFavorite);
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors',
        isFavorite
          ? 'text-primary hover:bg-accent'
          : 'text-muted-foreground/60 hover:bg-accent hover:text-muted-foreground',
        className
      )}
    >
      <Star size={size} className={isFavorite ? 'fill-primary' : 'fill-transparent'} />
    </button>
  );
}
