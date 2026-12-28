import { cn } from '@/lib/utils';
import { Tag } from '../Tag';

const fadeMask = {
  maskImage: 'linear-gradient(to right, black calc(100% - 20px), transparent 100%)'
};

interface Tag {
  name: string;
  category?: string;
}

interface Props {
  tags: Tag[];
}

export function ContentTagList({ tags }: Props) {
  return (
    <div
      data-testid='tag-row'
      className={cn(
        'flex gap-1 overflow-x-auto h-5.5 no-scrollbar',
        tags.length === 0 && 'invisible'
      )}
      style={fadeMask}
    >
      {tags.map((tag) => (
        <Tag key={tag.name}>{tag.name}</Tag>
      ))}
      {tags.length > 0 && <span className='shrink-0 w-5' aria-hidden='true' />}
    </div>
  );
}
