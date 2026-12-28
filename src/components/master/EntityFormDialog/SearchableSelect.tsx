import { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { isImeKeyEvent } from '@/utils/imeGuard';
import { includesMatch } from '@/utils/kanaMatch';

export interface SearchableSelectOption {
  value: string;
  label: string;
}

interface Props {
  /** トリガーの id（外の `<Label htmlFor>` と結ぶ） */
  id?: string;
  options: ReadonlyArray<SearchableSelectOption>;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** トリガーに足すクラス（変更済みのオレンジ枠など） */
  className?: string;
}

/**
 * 候補が多いとき用の、検索できる select。
 *
 * 候補は 100 件を超える想定なので**表示件数に上限を設け、切った件数を必ず出す**
 * （無言で切ると「全部見えている」と読まれ、探し物が無いと誤解される）。
 */
const MAX_VISIBLE_OPTIONS = 50;

export function SearchableSelect({ id, options, value, onChange, placeholder, className }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selectedLabel = options.find((o) => o.value === value)?.label ?? '';

  const matched = useMemo(() => {
    const q = query.trim();
    if (q === '') return options;
    return options.filter((o) => includesMatch(o.label, q));
  }, [options, query]);

  const visible = matched.slice(0, MAX_VISIBLE_OPTIONS);
  const hiddenCount = matched.length - visible.length;
  const activeOptionId = visible[activeIndex] ? `${listId}-opt-${activeIndex}` : undefined;

  function commit(option: SearchableSelectOption) {
    onChange(option.value);
    setOpen(false);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    // 開くたびに前回の絞り込みを引きずらない
    if (next) {
      setQuery('');
      setActiveIndex(0);
    }
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    // Safari は compositionend → keydown(isComposing=false, keyCode=13) の順で配るため、
    // nativeEvent.isComposing だけでは変換確定の Enter を弾けない（→ imeGuard.ts）
    if (isImeKeyEvent(e)) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, visible.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const option = visible[activeIndex];
      if (option) commit(option);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type='button'
          role='combobox'
          aria-expanded={open}
          aria-haspopup='listbox'
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none',
            'focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            className
          )}
        >
          <span className={cn('truncate', selectedLabel === '' && 'text-muted-foreground')}>
            {selectedLabel === '' ? placeholder : selectedLabel}
          </span>
          <ChevronDown size={16} className='shrink-0 opacity-50' />
        </button>
      </PopoverTrigger>
      {/* UnifiedModal（カード z-[70]）の中で開くので z-[80] が要る */}
      <PopoverContent
        className='z-[80] w-[var(--radix-popover-trigger-width)] p-0'
        align='start'
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          inputRef.current?.focus();
        }}
        onEscapeKeyDown={(e) => {
          // 変換中の Esc は IME の取り消しであって、ポップオーバーを閉じる操作ではない
          if (isImeKeyEvent(e)) e.preventDefault();
        }}
      >
        <div className='flex items-center gap-2 border-b border-border px-3 py-2'>
          <Search size={14} className='shrink-0 text-muted-foreground' />
          <input
            ref={inputRef}
            type='search'
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder='絞り込む'
            aria-label='候補を絞り込む'
            aria-controls={listId}
            aria-activedescendant={activeOptionId}
            className='w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground'
          />
        </div>
        {visible.length === 0 ? (
          <p className='px-3 py-4 text-center text-sm text-muted-foreground'>
            該当する候補がありません
          </p>
        ) : (
          <ul id={listId} role='listbox' className='max-h-64 list-none overflow-y-auto p-1'>
            {visible.map((option, i) => (
              <li
                key={option.value}
                id={`${listId}-opt-${i}`}
                role='option'
                aria-selected={option.value === value}
                onClick={() => commit(option)}
                onMouseEnter={() => setActiveIndex(i)}
                className={cn(
                  'cursor-pointer truncate rounded-sm px-2 py-1.5 text-sm',
                  i === activeIndex && 'bg-accent',
                  option.value === value && 'font-medium'
                )}
              >
                {option.label}
              </li>
            ))}
          </ul>
        )}
        {hiddenCount > 0 && (
          <p className='border-t border-border px-3 py-2 text-xs text-muted-foreground'>
            他 {hiddenCount} 件。絞り込んでください
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
