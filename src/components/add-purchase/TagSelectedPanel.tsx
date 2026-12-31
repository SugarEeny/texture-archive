import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import type { TagEntry } from '../../hooks/useTagForm';
import { useTagLabel } from '../../hooks/useTagLabel';

interface Props {
  tags: TagEntry[];
  onRemove: (index: number) => void;
  emptyText?: string;
  className?: string;
}

export function TagSelectedPanel({ tags, onRemove, emptyText = 'タグなし', className }: Props) {
  const tagLabel = useTagLabel();
  return (
    <div
      className={cn('flex flex-col h-64 bg-background rounded-xl border border-border', className)}
    >
      <div className='flex-1 overflow-y-auto px-2 pt-2 pb-2'>
        {tags.length === 0 ? (
          <div className='h-full flex items-center justify-center text-sm text-muted-foreground'>
            {emptyText}
          </div>
        ) : (
          <div className='flex flex-wrap gap-1.5 content-start'>
            {tags.map((tag, idx) => (
              <Badge
                key={idx}
                variant='secondary'
                aria-label={`${tag.name} を削除`}
                className='cursor-pointer bg-muted text-foreground hover:bg-destructive/10 hover:text-destructive transition-colors gap-1'
                onClick={() => onRemove(idx)}
              >
                {tagLabel(tag)}
                <span className='text-xs opacity-60'>×</span>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
