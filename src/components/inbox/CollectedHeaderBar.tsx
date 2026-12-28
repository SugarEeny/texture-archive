import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { CollectedSelectionBar } from './CollectedSelectionBar';
import { InboxSearchInput } from './InboxSearchInput';
import { CollectedFilterButton } from './CollectedFilterButton';
import { CollectedMoreMenu } from './CollectedMoreMenu';

interface Props {
  /** lg 未満（`detail.isNarrow`）。SP は選択・一括反映を「⋯」へ畳む */
  isNarrow: boolean;
  selection: {
    selectionMode: boolean;
    bar: ComponentProps<typeof CollectedSelectionBar>;
    onEnter: () => void;
  };
  /** 絞り込みボタン（ドロワー）の props。検索語 q もここの filters / onChange で読み書きする */
  filter: ComponentProps<typeof CollectedFilterButton>;
  onApply: () => void;
}

/**
 * 採録一覧の見出し行。[h1(PC は title-lg / SP は sr-only)] [選択帯(選択モード)] [検索 + 絞り込み] [⋯(SP)] [選択・一括反映(PC)]。
 * 検索欄は選択モードの切り替えで作り直されない（兄弟の並びと位置を変えない）。
 * 選択モードは左の枠だけ選択帯に差し替え、検索 + 絞り込みは残す
 */
export function CollectedHeaderBar({ isNarrow, selection, filter, onApply }: Props) {
  const { selectionMode } = selection;
  const showActions = !selectionMode;
  return (
    <div className='@container flex flex-wrap items-center gap-x-2 gap-y-3 lg:gap-x-4'>
      <h1 className='text-xl font-bold tracking-[-0.01em] max-lg:sr-only'>作品の取り込み</h1>
      {selectionMode && (
        <div className='min-w-0 max-lg:basis-full'>
          <CollectedSelectionBar {...selection.bar} />
        </div>
      )}
      <div className='flex min-w-0 flex-1 gap-2 lg:min-w-48 lg:max-w-80'>
        <InboxSearchInput
          q={filter.filters.q}
          onCommit={(q) => filter.onChange({ ...filter.filters, q })}
          placeholder='題名・ID で絞り込み'
          className='flex-1'
        />
        <CollectedFilterButton {...filter} />
      </div>
      {isNarrow && showActions && (
        <CollectedMoreMenu onSelect={selection.onEnter} onApply={onApply} />
      )}
      {!isNarrow && showActions && (
        <div className='ml-auto flex items-center gap-2'>
          <Button type='button' variant='outline' size='sm' onClick={selection.onEnter}>
            選択
          </Button>
          <Button type='button' variant='outline' size='sm' onClick={onApply}>
            一括反映
          </Button>
        </div>
      )}
    </div>
  );
}
