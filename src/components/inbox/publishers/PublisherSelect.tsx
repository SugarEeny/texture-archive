import { memo, useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '../../../lib/utils';
import { includesMatch } from '@/utils/kanaMatch';

interface PublisherOption {
  id: number;
  name: string;
  nameReading: string | null;
  aliases: string[];
}

interface Props {
  /** 選んでいるパブリッシャー。無ければ null */
  selected: { id: number; name: string } | null;
  /** 別名で一致したときに添える、届いた名前（「別名: …」）。無ければ省略 */
  aliasHint?: string | null;
  /** 届いた名前で引けた候補（一致の種類のタグ付きで先頭に出す）。無ければ null */
  candidate: { id: number; name: string; via: 'name' | 'alias' } | null;
  /** 全パブリッシャー。検索対象 */
  options: readonly PublisherOption[];
  onSelect: (ref: { id: number; name: string }) => void;
  /** 選択肢を取れていない（空配列で「該当なし」と嘘をつかない） */
  unavailable?: boolean;
  disabled?: boolean;
}

/** 検索結果の表示上限（全件を描かない） */
export const PUBLISHER_SEARCH_LIMIT = 50;

const TRIGGER_BASE =
  'flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border bg-background px-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';
const TAG = 'shrink-0 rounded-full px-2 text-[11px] leading-[22px]';
const OPTION =
  'flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent';

const matches = (o: PublisherOption, q: string) =>
  [o.name, o.nameReading ?? '', ...o.aliases].some((t) => t !== '' && includesMatch(t, q));

/**
 * 対応させるパブリッシャーの選択（承認済みデザイン案 A の「対応先」）。
 * 開くと、名前で引けた候補（一致の種類のタグ付き）→ 検索欄の順。検索は名前・別名・読みを
 * かなを区別せずに絞り、結果は 50 件まで。未選択のときは虫眼鏡 + 警告の枠。
 * 選択値は持たず、開閉と検索語だけを内側に持つ（`PayeeCreatorSelect` と同じ作り。一般化はしない）。
 */
export const PublisherSelect = memo(function PublisherSelect({
  selected,
  aliasHint = null,
  candidate,
  options,
  onSelect,
  unavailable = false,
  disabled = false
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim();
    if (q === '') return [];
    return options.filter((o) => matches(o, q)).slice(0, PUBLISHER_SEARCH_LIMIT);
  }, [options, query]);

  const pick = (ref: { id: number; name: string }) => {
    onSelect({ id: ref.id, name: ref.name });
    setOpen(false);
    setQuery('');
  };
  const isSelected = (id: number) => id === selected?.id;

  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          role='combobox'
          aria-label='パブリッシャー'
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            TRIGGER_BASE,
            selected ? 'border-border-strong' : 'border-warning',
            disabled && 'opacity-60'
          )}
        >
          {!selected && <Search className='size-4 shrink-0 text-muted-foreground' aria-hidden />}
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}>
            {selected ? selected.name : 'パブリッシャーを名前で探す'}
            {selected && aliasHint && (
              <span className='ml-2 text-xs text-muted-foreground'>別名: {aliasHint}</span>
            )}
          </span>
          <ChevronDown className='size-4 shrink-0 text-muted-foreground' aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-(--radix-popover-trigger-width) min-w-60 rounded-xl p-1'
      >
        <div role='listbox' aria-label='パブリッシャー'>
          {candidate && (
            <button
              type='button'
              role='option'
              aria-selected={isSelected(candidate.id)}
              onClick={() => pick(candidate)}
              className={cn(OPTION, isSelected(candidate.id) && 'text-primary')}
            >
              <span className='min-w-0 flex-1 truncate'>{candidate.name}</span>
              <span className={cn(TAG, 'bg-muted text-muted-foreground')}>
                {candidate.via === 'name' ? '本名で一致' : '別名で一致'}
              </span>
              {isSelected(candidate.id) && <Check className='size-4 shrink-0' aria-hidden />}
            </button>
          )}
          {results.map((o) => (
            <button
              key={o.id}
              type='button'
              role='option'
              aria-selected={isSelected(o.id)}
              onClick={() => pick(o)}
              className={cn(OPTION, isSelected(o.id) && 'text-primary')}
            >
              <span className='min-w-0 flex-1 truncate'>{o.name}</span>
              {isSelected(o.id) && <Check className='size-4 shrink-0' aria-hidden />}
            </button>
          ))}
          {unavailable && (
            <p className='px-2 py-2 text-xs text-muted-foreground'>
              パブリッシャー一覧を読み込めませんでした
            </p>
          )}
          {!unavailable && query.trim() !== '' && results.length === 0 && (
            <p className='px-2 py-2 text-xs text-muted-foreground'>見つかりません</p>
          )}
        </div>
        <input
          type='text'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='パブリッシャーを検索…'
          aria-label='パブリッシャーを検索'
          className='mt-1 h-9 w-full rounded-lg border-t border-border bg-transparent px-2 text-sm outline-none'
        />
      </PopoverContent>
    </Popover>
  );
});
