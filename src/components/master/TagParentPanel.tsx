import { cn } from '@/lib/utils';
import { useTagLabel } from '@/hooks/useTagLabel';

export interface ParentTagEntry {
  id: number;
  name: string;
  primaryParentTitle: string | null;
}

interface Props {
  tags: ParentTagEntry[];
  primaryId: number | null;
  onRemove: (id: number) => void;
  onSetPrimary: (id: number | null) => void;
  className?: string;
}

export function TagParentPanel({ tags, primaryId, onRemove, onSetPrimary, className }: Props) {
  const tagLabel = useTagLabel();
  return (
    <div className={cn('flex flex-col h-64 bg-muted rounded-xl border border-border', className)}>
      <div className='flex-1 overflow-y-auto px-2 pt-2 pb-2'>
        {tags.length === 0 ? (
          <div className='h-full flex items-center justify-center text-sm text-muted-foreground'>
            親タグなし
          </div>
        ) : (
          <div className='flex flex-wrap gap-1.5 content-start'>
            {tags.map((tag) => {
              const isPrimary = tag.id === primaryId;
              return (
                <span
                  key={tag.id}
                  data-primary={isPrimary ? 'true' : undefined}
                  className={cn(
                    'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border cursor-pointer select-none transition-colors',
                    isPrimary
                      ? 'bg-primary/15 text-primary border-primary/40 font-medium'
                      : 'bg-muted text-muted-foreground border-border hover:bg-accent'
                  )}
                  onClick={() => onSetPrimary(isPrimary ? null : tag.id)}
                >
                  {tagLabel(tag)}
                  <button
                    type='button'
                    aria-label={`${tag.name} を削除`}
                    className='opacity-60 hover:opacity-100 hover:text-destructive ml-0.5'
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(tag.id);
                    }}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div className='shrink-0 px-2.5 py-1.5 border-t border-border'>
        <p className='text-xs text-muted-foreground'>クリックで Primary を設定</p>
      </div>
    </div>
  );
}
