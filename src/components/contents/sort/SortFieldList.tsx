import { SortField, SortItem, SortOrder } from '../../../types/ui';
import { SORT_FIELD_CONFIGS } from './sortConfig';
import { useFilterState } from '../../../hooks/useFilterState';
import { useContentsListScope } from '../../../hooks/useContentsListScope';

interface Props {
  sortState: SortItem[];
  onAdd: (field: SortField, order: SortOrder) => void;
}

export function SortFieldList({ sortState, onAdd }: Props) {
  const activeFields = new Set(sortState.map((s) => s.field));
  // 「リスト追加順」はマイリストを開いているときだけ、「削除日」はゴミ箱でだけ候補に出す
  const { filterState } = useFilterState();
  const scope = useContentsListScope();
  const fields = SORT_FIELD_CONFIGS.filter(
    (c) => (!c.requiresList || filterState.list != null) && (!c.requiresTrash || scope === 'trash')
  );

  return (
    <ul className='space-y-1'>
      {fields.map(({ field, label, defaultOrder }) => {
        const isAdded = activeFields.has(field);
        return (
          <li key={field}>
            <button
              type='button'
              aria-label={label}
              disabled={isAdded}
              onClick={() => onAdd(field, defaultOrder)}
              className={[
                'w-full rounded-xl px-3 py-1.5 text-sm text-left transition-colors',
                isAdded
                  ? 'opacity-40 cursor-not-allowed bg-muted'
                  : 'hover:bg-accent hover:text-accent-foreground'
              ].join(' ')}
            >
              {label}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
