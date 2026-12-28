import type { ComponentProps } from 'react';
import { InboxSearchInput } from '../InboxSearchInput';
import { InboxFilterButton } from '../InboxFilterButton';

interface Props {
  search: ComponentProps<typeof InboxSearchInput>;
  filter: ComponentProps<typeof InboxFilterButton>;
}

/**
 * クリエイターの取り込み一覧の見出し行。[見出し(PC は title-lg / SP は sr-only)] [検索 + 絞り込み]。
 * 件数付きの切り替えは置かない。
 * 絞り込みのドロワーは呼び出し側が `filter.renderDrawer` で描く（`PaymentsFilterDrawer` を流用）。
 */
export function CreatorsHeaderBar({ search, filter }: Props) {
  return (
    <div className='@container flex flex-wrap items-center gap-x-2 gap-y-3 lg:gap-x-4'>
      <h1 className='text-xl font-bold tracking-[-0.01em] max-lg:sr-only'>
        クリエイターの取り込み
      </h1>
      <div className='flex min-w-0 flex-1 gap-2 lg:min-w-48 lg:max-w-80'>
        <InboxSearchInput {...search} className='flex-1' />
        <InboxFilterButton {...filter} />
      </div>
    </div>
  );
}
