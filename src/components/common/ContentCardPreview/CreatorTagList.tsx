import { cn } from '@/lib/utils';
import { Tag } from '../Tag';

const fadeMask = {
  maskImage: 'linear-gradient(to right, black calc(100% - 20px), transparent 100%)'
};

interface Creator {
  name: string;
  role?: string;
}

interface Props {
  creators: Creator[];
}

export function CreatorTagList({ creators }: Props) {
  const labels = creators.map((c) => (c.role ? `${c.role}: ${c.name}` : c.name));
  return (
    <div
      data-testid='creator-row'
      className={cn(
        'flex gap-1 overflow-x-auto h-5.5 no-scrollbar',
        labels.length === 0 && 'invisible'
      )}
      style={fadeMask}
    >
      {labels.map((label) => (
        <Tag key={label} variant='accent'>
          {label}
        </Tag>
      ))}
      {labels.length > 0 && <span className='shrink-0 w-5' aria-hidden='true' />}
    </div>
  );
}
