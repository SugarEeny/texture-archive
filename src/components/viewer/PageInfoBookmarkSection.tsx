import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  comment: string;
  onCommentChange: (v: string) => void;
  isModified?: boolean;
  onReset?: () => void;
}

export function PageInfoBookmarkSection({ comment, onCommentChange, isModified, onReset }: Props) {
  return (
    <div className='px-4 pt-3 pb-2 border-b border-border shrink-0'>
      <div className='flex items-center gap-1.5 mb-1.5'>
        <span
          className={cn(
            'text-xs font-semibold uppercase tracking-wide',
            isModified ? 'text-warning' : 'text-muted-foreground'
          )}
        >
          ブックマーク
        </span>
        {isModified && onReset && (
          <button
            type='button'
            aria-label='ブックマークをリセット'
            onClick={onReset}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <p className='text-sm text-muted-foreground mb-2'>このページをブックマークします</p>
      <textarea
        value={comment}
        onChange={(e) => onCommentChange(e.target.value)}
        placeholder='コメント（任意）'
        rows={3}
        className='w-full rounded-lg border border-border bg-background px-2 py-1 text-sm resize-none'
      />
    </div>
  );
}
