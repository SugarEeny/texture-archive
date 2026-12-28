import { createElement } from 'react';
import { cn } from '@/lib/utils';
import { VIEW_ICON_KEYS, VIEW_ICON_LABEL, getViewIcon } from '../../utils/viewIcons';

interface Props {
  value: string;
  onChange: (icon: string) => void;
}

/**
 * カスタムビューのアイコン選択グリッド。21 個のプリセットを 7 列 × 3 行で並べる。
 *
 * 選択は面（`bg-primary-soft`）とリングで示す。硬い border で囲むとサイドバーの
 * 落ち着いたトーンから浮くため。
 */
export function ViewIconPicker({ value, onChange }: Props) {
  return (
    <div role='radiogroup' aria-label='アイコン' className='grid grid-cols-7 gap-1'>
      {VIEW_ICON_KEYS.map((key) => {
        const selected = key === value;
        return (
          <button
            key={key}
            type='button'
            role='radio'
            aria-checked={selected}
            aria-label={VIEW_ICON_LABEL[key]}
            title={VIEW_ICON_LABEL[key]}
            onClick={() => onChange(key)}
            className={cn(
              'flex aspect-square items-center justify-center rounded-lg transition-colors',
              selected
                ? 'bg-primary-soft text-primary ring-1 ring-primary/40'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            )}
          >
            {createElement(getViewIcon(key), { size: 18 })}
          </button>
        );
      })}
    </div>
  );
}
