import { MatchedAliasHint } from '../entity-picker/MatchedAliasHint';
import { PeopleAvatar } from '../people/PeopleAvatar';
import type { SearchSuggestions } from '../../services/api';

type PublisherItem = SearchSuggestions['publishers'][number];
type CreatorItem = SearchSuggestions['creators'][number];

interface Props {
  publishers: PublisherItem[];
  creators: CreatorItem[];
  onPublisherClick: (item: PublisherItem) => void;
  onCreatorClick: (item: CreatorItem) => void;
  activePublisherIndex?: number;
  activeCreatorIndex?: number;
}

export function SuggestionPeopleSection({
  publishers,
  creators,
  onPublisherClick,
  onCreatorClick,
  activePublisherIndex = -1,
  activeCreatorIndex = -1
}: Props) {
  if (publishers.length === 0 && creators.length === 0) return null;

  return (
    <section className='px-4 py-3'>
      <div className='text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground mb-3'>
        クリエイター / パブリッシャー
      </div>
      <div className='space-y-1'>
        {publishers.map((item, index) => (
          <button
            key={`pub-${item.id}`}
            className={`w-full p-3 rounded-lg hover:bg-accent cursor-pointer text-left flex items-center gap-4 ${index === activePublisherIndex ? 'bg-accent' : ''}`}
            onClick={() => onPublisherClick(item)}
          >
            <PeopleAvatar
              kind='publisher'
              id={item.id}
              name={item.name}
              iconPath={item.iconPath}
              className='w-12 h-12 rounded-full text-sm bg-primary text-primary-foreground'
            />
            <div className='min-w-0'>
              <div className='font-bold text-foreground text-sm truncate'>{item.name}</div>
              <div className='text-xs text-muted-foreground'>
                パブリッシャー
                <MatchedAliasHint matchedAlias={item.matchedAlias} />
              </div>
            </div>
          </button>
        ))}
        {creators.map((item, index) => (
          <button
            key={`cre-${item.id}`}
            className={`w-full p-3 rounded-lg hover:bg-accent cursor-pointer text-left flex items-center gap-4 ${index === activeCreatorIndex ? 'bg-accent' : ''}`}
            onClick={() => onCreatorClick(item)}
          >
            <PeopleAvatar
              kind='creator'
              id={item.id}
              name={item.name}
              iconPath={item.iconPath}
              className='w-12 h-12 rounded-full text-sm bg-secondary text-secondary-foreground'
            />
            <div className='min-w-0'>
              <div className='font-bold text-foreground text-sm truncate'>{item.name}</div>
              <div className='text-xs text-muted-foreground'>
                クリエイター
                <MatchedAliasHint matchedAlias={item.matchedAlias} />
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
