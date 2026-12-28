import type { SearchSuggestions } from '../../services/api';
import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';

type ContentItem = SearchSuggestions['contents'][number];

interface Props {
  contents: ContentItem[];
  onContentClick: (item: ContentItem) => void;
  activeIndex?: number;
}

export function SuggestionContentSection({ contents, onContentClick, activeIndex = -1 }: Props) {
  if (contents.length === 0) return null;

  return (
    <section className='px-4 py-3'>
      <div className='text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground mb-3'>
        作品
      </div>
      <div className='grid grid-cols-2 gap-2'>
        {contents.map((item, index) => (
          <button
            key={item.id}
            className={`p-3 rounded-lg hover:bg-accent cursor-pointer text-left flex gap-4 items-start ${index === activeIndex ? 'bg-accent' : ''}`}
            onClick={() => onContentClick(item)}
          >
            <div className='w-16 h-16 rounded-lg overflow-hidden shrink-0'>
              {item.thumbnailUrl ? (
                <img
                  src={item.thumbnailUrl}
                  alt={item.title}
                  className='w-full h-full object-contain'
                />
              ) : (
                <ContentTypePlaceholder contentTypeId={item.contentTypeId} iconSize={28} />
              )}
            </div>
            <div className='flex flex-col justify-center min-w-0'>
              <span className='font-bold text-foreground text-sm leading-snug line-clamp-3'>
                {item.title}
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
