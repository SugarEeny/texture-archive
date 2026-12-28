import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ScoreStarsInput } from '../common/ScoreStarsInput';

interface Props {
  score: number | null;
  onChange: (score: number | null) => void;
  isModified?: boolean;
  onReset?: () => void;
}

export function PageMetaScoreRow({ score, onChange, isModified, onReset }: Props) {
  return (
    <div className='px-4 pt-3 pb-2 border-b border-border shrink-0'>
      <div className='flex items-center gap-1.5 mb-1.5'>
        <span
          className={cn(
            'text-xs font-semibold uppercase tracking-wide',
            isModified ? 'text-warning' : 'text-muted-foreground'
          )}
        >
          評価
        </span>
        {isModified && onReset && (
          <button
            type='button'
            aria-label='評価をリセット'
            onClick={onReset}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <ScoreStarsInput score={score} onChange={onChange} />
    </div>
  );
}
