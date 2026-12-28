import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { ScoreStarsInput } from '../common/ScoreStarsInput';

interface Props {
  score: number | null;
  onChange: (v: number | null) => void;
  isModified?: boolean;
  onReset?: () => void;
}

export function ScoreField({ score, onChange, isModified, onReset }: Props) {
  return (
    <div className='space-y-1.5'>
      <div className='flex items-center gap-1.5'>
        <Label className={cn('text-xs', isModified ? 'text-warning' : 'text-muted-foreground')}>
          評価
        </Label>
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
