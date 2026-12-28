import { cn } from '@/lib/utils';

const fadeMask = {
  maskImage: 'linear-gradient(to right, black calc(100% - 20px), transparent 100%)'
};

interface Props {
  title: string;
  seriesName?: string;
  publisherName?: string;
  isEmpty: boolean;
}

export function TitleBlock({ title, seriesName, publisherName, isEmpty }: Props) {
  return (
    <div
      className={cn(
        'overflow-x-auto overflow-y-clip no-scrollbar h-[2.35rem]',
        isEmpty && 'invisible'
      )}
      style={fadeMask}
    >
      <div className='inline-block pr-5'>
        <p
          className={cn(
            'text-sm font-semibold whitespace-nowrap',
            !title && 'text-muted-foreground'
          )}
        >
          {title || 'タイトル未入力'}
        </p>
        <p className='text-xs text-muted-foreground whitespace-nowrap h-[1.1rem]'>
          {seriesName || publisherName || ''}
        </p>
      </div>
    </div>
  );
}
