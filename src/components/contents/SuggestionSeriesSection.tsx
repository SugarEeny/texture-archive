import { MatchedAliasHint } from '../entity-picker/MatchedAliasHint';
import { PeopleAvatar } from '../people/PeopleAvatar';
import type { SearchSuggestions } from '../../services/api';

type SeriesItem = SearchSuggestions['series'][number];

interface Props {
  series: SeriesItem[];
  onSeriesClick: (item: SeriesItem) => void;
  activeIndex?: number;
}

/**
 * 検索サジェストのシリーズ候補。SuggestionPeopleSection と同じ行レイアウトだが、
 * シリーズはアイコンを持たないため PeopleAvatar は常に頭文字フォールバックになる。
 */
export function SuggestionSeriesSection({ series, onSeriesClick, activeIndex = -1 }: Props) {
  if (series.length === 0) return null;

  return (
    <section className='px-4 py-3'>
      <div className='text-[11px] font-bold tracking-[0.08em] uppercase text-muted-foreground mb-3'>
        シリーズ
      </div>
      <div className='space-y-1'>
        {series.map((item, index) => (
          <button
            key={`ser-${item.id}`}
            className={`w-full p-3 rounded-lg hover:bg-accent cursor-pointer text-left flex items-center gap-4 ${index === activeIndex ? 'bg-accent' : ''}`}
            onClick={() => onSeriesClick(item)}
          >
            <PeopleAvatar
              kind='series'
              id={item.id}
              name={item.name}
              className='w-12 h-12 rounded-full text-sm bg-muted text-muted-foreground'
            />
            <div className='min-w-0'>
              <div className='font-bold text-foreground text-sm truncate'>{item.name}</div>
              <div className='text-xs text-muted-foreground'>
                シリーズ
                <MatchedAliasHint matchedAlias={item.matchedAlias} />
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
