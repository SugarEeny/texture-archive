import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  children: React.ReactNode;
  isModified?: boolean;
  onReset?: () => void;
}

export function SectionHeading({ children, isModified, onReset }: Props) {
  return (
    <div className='flex items-center gap-1.5 mb-4'>
      <p
        className={cn(
          'text-xs font-semibold uppercase tracking-wide',
          isModified ? 'text-warning' : 'text-muted-foreground'
        )}
      >
        {children}
      </p>
      {isModified && onReset && (
        <button
          type='button'
          onClick={onReset}
          className='text-muted-foreground hover:text-foreground'
        >
          <RotateCcw size={11} />
        </button>
      )}
    </div>
  );
}
