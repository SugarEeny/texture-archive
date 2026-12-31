import { memo, useMemo, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '../../../lib/utils';
import { creatorDisplayLabel } from '../../../utils/creatorDisplayLabel';
import { CANDIDATE_REASONS } from '../../../utils/creators/creatorCandidates';
import type { CreatorCandidateDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import { includesMatch } from '@/utils/kanaMatch';

interface CreatorOption {
  id: number;
  name: string;
  distinguishingText: string | null;
}

interface Props {
  /** 選んでいるクリエイター（表示名は呼び出し側が組む）。無ければ null */
  selected: { id: number; label: string } | null;
  /** サーバーが挙げた候補。理由のタグ（本名で一致・同じリンクなど）を付けて先頭に並べる */
  candidates: readonly CreatorCandidateDto[];
  /** 全クリエイター（マスタ）。「他のクリエイターを検索…」の検索対象 */
  creators: readonly CreatorOption[];
  onSelect: (id: number) => void;
  disabled?: boolean;
}

/** 検索結果の表示上限（全件を描かない） */
export const CREATOR_SEARCH_LIMIT = 50;

const TRIGGER_BASE =
  'flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border bg-background px-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';
const TAG = 'shrink-0 rounded-full px-2 text-[11px] leading-[22px]';
const OPTION =
  'flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent';

/**
 * 支払先に対応させるクリエイターの選択（承認済みデザイン「クリエイター見出し ・ 4 つの状態」）。
 * 開くと、候補（理由のタグ付き）→ 検索欄の順。検索欄は全クリエイターを名前・区別用
 * テキストで絞り込み、結果は 50 件まで。状態（選択値）は持たず、開閉と検索語だけを内側に持つ。
 * `EntityPickerModal` は使わない（ペインの中で完結する軽い選択のため）。
 */
export const PayeeCreatorSelect = memo(function PayeeCreatorSelect({
  selected,
  candidates,
  creators,
  onSelect,
  disabled = false
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim();
    if (q === '') return [];
    return creators
      .filter((c) => includesMatch(creatorDisplayLabel(c), q))
      .slice(0, CREATOR_SEARCH_LIMIT);
  }, [creators, query]);

  const pick = (id: number) => {
    onSelect(id);
    setOpen(false);
    setQuery('');
  };
  const placeholder = candidates.length > 0 ? '選んでください' : 'クリエイターを選ぶ';

  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          role='combobox'
          aria-label='クリエイター'
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            TRIGGER_BASE,
            selected ? 'border-border-strong' : 'border-warning',
            disabled && 'opacity-60'
          )}
        >
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDown className='size-4 shrink-0 text-muted-foreground' aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-(--radix-popover-trigger-width) min-w-60 rounded-xl p-1'
      >
        <div role='listbox' aria-label='クリエイター'>
          {candidates.map((c) => (
            <button
              key={`c-${c.id}`}
              type='button'
              role='option'
              aria-selected={c.id === selected?.id}
              onClick={() => pick(c.id)}
              className={cn(OPTION, c.id === selected?.id && 'text-primary')}
            >
              <span className='min-w-0 flex-1 truncate'>{creatorDisplayLabel(c)}</span>
              <span className={cn(TAG, 'bg-muted text-muted-foreground')}>
                {CANDIDATE_REASONS[c.via]}
              </span>
              {c.id === selected?.id && <Check className='size-4 shrink-0' aria-hidden />}
            </button>
          ))}
          {results.map((c) => (
            <button
              key={`r-${c.id}`}
              type='button'
              role='option'
              aria-selected={c.id === selected?.id}
              onClick={() => pick(c.id)}
              className={cn(OPTION, c.id === selected?.id && 'text-primary')}
            >
              <span className='min-w-0 flex-1 truncate'>{creatorDisplayLabel(c)}</span>
              {c.id === selected?.id && <Check className='size-4 shrink-0' aria-hidden />}
            </button>
          ))}
          {query.trim() !== '' && results.length === 0 && (
            <p className='px-2 py-2 text-xs text-muted-foreground'>見つかりません</p>
          )}
        </div>
        <input
          type='text'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='他のクリエイターを検索…'
          aria-label='クリエイターを検索'
          className='mt-1 h-9 w-full rounded-lg border-t border-border bg-transparent px-2 text-sm outline-none'
        />
      </PopoverContent>
    </Popover>
  );
});
