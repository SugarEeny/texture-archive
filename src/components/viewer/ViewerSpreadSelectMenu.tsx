import { Bookmark } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FLOATING_TEXT_MUTED } from './floatingMenuStyles';

interface Props {
  /** 画面の左右順に並んだページ番号（rtl 済み）。1 要素のこともある */
  displayPages: readonly number[];
  onSelect: (page: number) => void;
  /** しおりが付いているページ */
  bookmarkedPages: ReadonlySet<number>;
}

interface ItemProps {
  page: number;
  label: string;
  hasBookmark: boolean;
  onSelect: (page: number) => void;
}

function SpreadSelectItem({ page, label, hasBookmark, onSelect }: ItemProps) {
  return (
    <button
      type='button'
      aria-label={`${label} ${page}`}
      onClick={() => onSelect(page)}
      className='relative flex min-w-[6rem] flex-col items-center rounded-lg px-3 py-2 text-sm hover:bg-accent'
    >
      <span className={cn('text-xs', FLOATING_TEXT_MUTED)}>{label}</span>
      <span className='text-base font-semibold'>{page}</span>
      {hasBookmark && (
        <Bookmark
          data-testid={`bookmark-badge-${page}`}
          className='absolute right-1 top-1 size-3 fill-current text-primary'
        />
      )}
    </button>
  );
}

/**
 * 見開き時の左右ページ選択メニューの中身。`ViewerAnchoredMenu` の子として使う
 * （面・位置・バックドロップは持たない）。旧 `ViewerSpreadSelectOverlay` の
 * 全画面オーバーレイをポップメニューへ置き換えるための部品。
 */
export function ViewerSpreadSelectMenu({ displayPages, onSelect, bookmarkedPages }: Props) {
  if (displayPages.length <= 1) {
    const page = displayPages[0];
    return (
      <div className='flex flex-row gap-1'>
        {page !== undefined && (
          <SpreadSelectItem
            page={page}
            label='このページ'
            hasBookmark={bookmarkedPages.has(page)}
            onSelect={onSelect}
          />
        )}
      </div>
    );
  }

  const [left, right] = displayPages;
  return (
    <div className='flex flex-row gap-1'>
      {left !== undefined && (
        <SpreadSelectItem
          page={left}
          label='左のページ'
          hasBookmark={bookmarkedPages.has(left)}
          onSelect={onSelect}
        />
      )}
      {right !== undefined && (
        <SpreadSelectItem
          page={right}
          label='右のページ'
          hasBookmark={bookmarkedPages.has(right)}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}
