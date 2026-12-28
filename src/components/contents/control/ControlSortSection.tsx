import { SortActiveList } from '../sort/SortActiveList';
import { SortFieldList } from '../sort/SortFieldList';
import { useSortState } from '../../../hooks/useSortState';

/**
 * 並び替えタブの中身。useSortState は元々 URL へ直接書くため、下書き（旧 useSortDraft）を
 * 挟まずそのまま繋ぐだけで即時反映になる。
 */
export function ControlSortSection() {
  const { sortState, addField, removeField, toggleOrder, moveUp, moveDown } = useSortState();

  return (
    <div className='space-y-3'>
      <div>
        <p className='sticky top-0 z-10 bg-card py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase'>
          適用中（上が優先）
        </p>
        <SortActiveList
          sortState={sortState}
          onToggleOrder={toggleOrder}
          onRemove={removeField}
          onMoveUp={moveUp}
          onMoveDown={moveDown}
        />
      </div>
      <div>
        <p className='sticky top-0 z-10 bg-card py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase'>
          項目を追加
        </p>
        <SortFieldList sortState={sortState} onAdd={addField} />
      </div>
    </div>
  );
}
