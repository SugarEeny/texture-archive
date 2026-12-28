import type { CompletionListResolved, CompletionListItem } from '../../types/ui';
import { CompletionCard } from './CompletionCard';

interface Props {
  list: CompletionListResolved;
  onCardClick: (item: CompletionListItem) => void;
  /** 作品形式 id → 表示名。省略時は既定ラベル */
  contentTypeNames?: ReadonlyMap<string, string>;
}

const NO_TYPE_NAMES: ReadonlyMap<string, string> = new Map();

export function CompletionListRow({ list, onCardClick, contentTypeNames = NO_TYPE_NAMES }: Props) {
  return (
    <section className='shrink-0'>
      <div className='mb-3 flex items-baseline gap-2 px-1'>
        <h3 className='text-base font-semibold text-foreground'>{list.name}</h3>
        <span className='text-xs text-muted-foreground'>{list.items.length}件</span>
      </div>
      <div className='scrollbar-thin scrollbar-thumb-white/10 flex gap-4 overflow-x-auto pb-2'>
        {list.items.map((item) => (
          <CompletionCard
            key={item.id}
            item={item}
            contentTypeNames={contentTypeNames}
            onClick={() => onCardClick(item)}
          />
        ))}
      </div>
    </section>
  );
}
