import { useState, type ReactNode } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { SearchInput } from '../common/SearchInput';
import { SquareThumb } from '../common/SquareThumb';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { formatDateTimeForDisplay } from '../../utils/formatters';
import { collectedTitleOf } from '../../utils/collected/collectedRoutes';
import { COLLECTED_PICKER_PAGE_SIZE } from '../../hooks/collected/useCollectedCandidate';
import type { CollectedItem } from '../../services/api/inboxApi';
import { includesMatch } from '@/utils/kanaMatch';

/** 打鍵のたびに一覧を組み直さないための待ち時間(ms)。取得はしないので短めでよい */
const SEARCH_DEBOUNCE_MS = 200;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 未紐付けの採録（useCollectedCandidate.unlinked）。null は読み込み中 */
  items: CollectedItem[] | null;
  error?: string | null;
  onSelect: (collectedId: number) => void;
}

/** 題名のクライアント絞り込み。サーバに題名検索が無い（ページングと噛み合わない）ので最新 100 件の中だけ */
function matchesQuery(item: CollectedItem, query: string): boolean {
  return query === '' || includesMatch(collectedTitleOf(item), query);
}

function PickerRow({ item, onSelect }: { item: CollectedItem; onSelect: (id: number) => void }) {
  return (
    <li>
      <button
        type='button'
        onClick={() => onSelect(item.id)}
        className='flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-accent'
      >
        {/* 小さな枠なので角丸は弱める（design_system §4） */}
        <SquareThumb
          src={item.thumbnailUrl}
          alt=''
          className='size-12 shrink-0 rounded-sm'
          iconSize={20}
        />
        <span className='min-w-0 flex-1'>
          <span className='line-clamp-1 text-sm font-medium'>{collectedTitleOf(item)}</span>
          <span className='block text-xs text-muted-foreground'>
            {item.platform} · {formatDateTimeForDisplay(item.collectedAt)}
          </span>
        </span>
      </button>
    </li>
  );
}

/** 開いている間だけマウントされる（検索語は開き直すたびに空へ戻る） */
function PickerBody({ items, error, onSelect }: Omit<Props, 'open' | 'onOpenChange'>) {
  const [query, setQuery] = useState('');
  const key = useDebouncedValue(query, SEARCH_DEBOUNCE_MS).trim();
  const filtered = items?.filter((item) => matchesQuery(item, key)) ?? null;

  let body: ReactNode;
  if (error) {
    body = <p className='py-8 text-center text-sm text-destructive'>{error}</p>;
  } else if (filtered === null) {
    body = <p className='py-8 text-center text-sm text-muted-foreground'>読み込み中...</p>;
  } else if (filtered.length === 0) {
    body = (
      <p className='py-8 text-center text-sm text-muted-foreground'>
        {items && items.length > 0 ? '該当する採録がありません' : '未紐付けの採録がありません'}
      </p>
    );
  } else {
    body = (
      <ul className='divide-y divide-border'>
        {filtered.map((item) => (
          <PickerRow key={item.id} item={item} onSelect={onSelect} />
        ))}
      </ul>
    );
  }

  return (
    <>
      <SearchInput
        value={query}
        onChange={setQuery}
        onClear={() => setQuery('')}
        placeholder='題名で絞り込む...'
        className='max-w-none'
      />
      <p className='text-xs text-muted-foreground'>
        未紐付けの採録のうち最新 {COLLECTED_PICKER_PAGE_SIZE} 件から選ぶ
      </p>
      <div className='min-h-0 flex-1 overflow-y-auto'>{body}</div>
    </>
  );
}

/** 鍵で当てられなかったときに、未紐付けの採録から人が選ぶダイアログ */
export function CollectedPickerDialog({
  open,
  onOpenChange,
  items,
  error = null,
  onSelect
}: Props) {
  const handleSelect = (id: number) => {
    onSelect(id);
    onOpenChange(false);
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='flex h-[80vh] w-full max-w-2xl flex-col gap-3 p-4 sm:p-6'
    >
      <DialogHeader>
        <DialogTitle>採録から選ぶ</DialogTitle>
      </DialogHeader>
      {open && <PickerBody items={items} error={error} onSelect={handleSelect} />}
      <DialogFooter>
        <Button type='button' variant='outline' onClick={() => onOpenChange(false)}>
          キャンセル
        </Button>
      </DialogFooter>
    </UnifiedModal>
  );
}
