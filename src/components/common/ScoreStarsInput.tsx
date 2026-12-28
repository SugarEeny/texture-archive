import { cn } from '@/lib/utils';
import { StarRating } from '@/components/ui/star-rating';

interface Props {
  score: number | null;
  onChange: (v: number | null) => void;
}

export function ScoreStarsInput({ score, onChange }: Props) {
  return (
    <div className='flex items-center gap-2 h-9'>
      <div className='relative flex items-center'>
        <StarRating
          rating={score}
          onChange={onChange}
          allowClear
          size={22}
          showClearButton={false}
        />
        {score === null && (
          <div className='absolute inset-0 flex items-center z-10 pointer-events-none'>
            <div className='w-full h-0.5 bg-muted-foreground' />
          </div>
        )}
      </div>
      <button
        type='button'
        onClick={() => onChange(null)}
        className={cn(
          'text-xs px-2 py-0.5 rounded-sm border transition-colors',
          score === null
            ? 'border-transparent text-primary bg-primary-soft'
            : 'border-border text-muted-foreground hover:border-muted-foreground'
        )}
      >
        未評価
      </button>
    </div>
  );
}
