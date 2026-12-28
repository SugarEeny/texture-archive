import { useState } from 'react';
import { Star, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StarRatingProps {
  rating: number | null;
  onChange?: (rating: number | null) => void;
  size?: number;
  readOnly?: boolean;
  allowClear?: boolean;
  showClearButton?: boolean;
}

export function StarRating({
  rating,
  onChange,
  size = 20,
  readOnly = false,
  allowClear = false,
  showClearButton = true
}: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const stars = [1, 2, 3, 4, 5];

  const handleClick = (star: number) => {
    if (readOnly || !onChange) return;
    if (allowClear && rating === star) {
      onChange(0);
    } else {
      onChange(star);
    }
    // タッチ後に mouseLeave が発火しないモバイル環境でホバー状態が残るのを防ぐ
    setHovered(null);
  };

  const handleClear = () => {
    if (!onChange) return;
    onChange(null);
  };

  // null と 0 はどちらも「星なし」として扱う
  const effectiveRating = rating ?? -1;

  // 評価はアクセントで塗る（docs/design_system.md §1.3「進捗・評価などの充填」）。
  // ホバー予告は同じアクセントを薄めて「まだ確定していない」ことを示す。
  // このファイルは data-slot を持たない自作で shadcn の管理外なので直接編集してよい
  const getStarClass = (star: number) => {
    if (star <= effectiveRating) return 'text-primary fill-primary';
    if (!readOnly && hovered !== null && hovered > effectiveRating && star <= hovered) {
      return 'text-primary/45 fill-primary/45';
    }
    return 'text-muted-foreground fill-transparent';
  };

  return (
    <div className='flex items-center gap-0.5'>
      {!readOnly && showClearButton && (
        <button
          type='button'
          aria-label='未評価に戻す'
          onClick={handleClear}
          className={cn(
            'mr-1 rounded-sm transition-colors hover:text-foreground',
            rating === null ? 'text-muted-foreground/40' : 'text-muted-foreground'
          )}
        >
          <X style={{ width: size - 4, height: size - 4 }} />
        </button>
      )}
      {stars.map((star) => (
        <Star
          key={star}
          style={{ width: size, height: size }}
          className={cn(
            'transition-colors',
            readOnly ? 'cursor-default' : 'cursor-pointer',
            getStarClass(star)
          )}
          onClick={() => handleClick(star)}
          onMouseEnter={() => !readOnly && setHovered(star)}
          onMouseLeave={() => !readOnly && setHovered(null)}
        />
      ))}
    </div>
  );
}
