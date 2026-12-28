import { ChevronUp, ChevronDown, X } from 'lucide-react';
import { SortField, SortItem } from '../../../types/ui';
import { getFieldConfig } from './sortConfig';

interface Props {
  sortState: SortItem[];
  onToggleOrder: (field: SortField) => void;
  onRemove: (field: SortField) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
}

export function SortActiveList({
  sortState,
  onToggleOrder,
  onRemove,
  onMoveUp,
  onMoveDown
}: Props) {
  if (sortState.length === 0) {
    return <p className='text-sm text-muted-foreground py-4 text-center'>ソート項目がありません</p>;
  }

  return (
    <div className='text-sm'>
      {sortState.map((item, index) => {
        const config = getFieldConfig(item.field);
        const label = config?.label ?? item.field;
        const orderLabel = config?.orderLabels[item.order] ?? item.order;
        return (
          <div
            key={item.field}
            className='grid grid-cols-[1.5rem_1fr_auto] items-center gap-1 rounded-sm px-2 py-1.5 hover:bg-accent'
          >
            <span className='text-center text-xs text-muted-foreground/60 font-mono'>
              {index + 1}
            </span>
            <button
              type='button'
              onClick={() => onToggleOrder(item.field)}
              className='flex items-center gap-2 text-left hover:text-primary'
            >
              <span className='font-medium'>{label}</span>
              <span className='text-xs text-muted-foreground'>{orderLabel}</span>
            </button>
            <div className='flex items-center gap-0.5'>
              <button
                type='button'
                aria-label='上に移動'
                disabled={index === 0}
                onClick={() => onMoveUp(index)}
                className='rounded-sm p-0.5 hover:bg-accent disabled:opacity-30'
              >
                <ChevronUp className='h-3.5 w-3.5' />
              </button>
              <button
                type='button'
                aria-label='下に移動'
                disabled={index === sortState.length - 1}
                onClick={() => onMoveDown(index)}
                className='rounded-sm p-0.5 hover:bg-accent disabled:opacity-30'
              >
                <ChevronDown className='h-3.5 w-3.5' />
              </button>
              <button
                type='button'
                aria-label='削除'
                onClick={() => onRemove(item.field)}
                className='rounded-sm p-0.5 hover:bg-accent text-muted-foreground hover:text-destructive'
              >
                <X className='h-3.5 w-3.5' />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
