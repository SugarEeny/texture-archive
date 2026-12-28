import { useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useAutocomplete } from '../../hooks/useAutocomplete';

interface AutocompleteInputProps extends Omit<
  React.ComponentProps<typeof Input>,
  'onChange' | 'onKeyDown'
> {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  maxItems?: number;
}

export function AutocompleteInput({
  value,
  onChange,
  suggestions,
  onKeyDown,
  maxItems = 8,
  className,
  ...rest
}: AutocompleteInputProps) {
  // string 候補専用のコンポーネント（オブジェクト候補は別コンポーネントで扱う）
  const ac = useAutocomplete<string>({ suggestions, value, onSelect: onChange, maxItems });
  const { handleKeyDown } = ac;

  const mergedKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      handleKeyDown(e);
      if (!e.defaultPrevented) onKeyDown?.(e);
    },
    [handleKeyDown, onKeyDown]
  );

  return (
    <div className='relative'>
      <Input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          ac.open();
        }}
        onFocus={ac.open}
        onBlur={ac.close}
        onKeyDown={mergedKeyDown}
        autoComplete='off'
        className={className}
        {...rest}
      />
      {ac.isOpen && (
        <ul
          role='listbox'
          className='absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-xl shadow-overlay max-h-60 overflow-y-auto py-1'
        >
          {ac.filtered.map((item, idx) => (
            <li
              key={item}
              role='option'
              aria-selected={idx === ac.activeIndex}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => ac.selectItem(item)}
              onMouseEnter={() => ac.setActiveIndex(idx)}
              className={cn(
                'px-3 py-1.5 text-sm cursor-pointer',
                idx === ac.activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent'
              )}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
