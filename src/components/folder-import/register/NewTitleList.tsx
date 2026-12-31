import { memo } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { Input } from '@/components/ui/input';
import type { FolderImportItemDto } from '@/types/folderImport';
import { importItemSummary } from '@/utils/folderImport/importItemView';
import { defaultNewTitle } from '@/utils/folderImport/newTitles';
import { ImportItemBadge } from '../ImportItemBadge';

interface RowProps {
  item: FolderImportItemDto;
  value: string;
  onChange: (item: FolderImportItemDto, title: string) => void;
}

const NewTitleRow = memo(function NewTitleRow({ item, value, onChange }: RowProps) {
  return (
    <div className='flex h-11 items-center gap-3 px-1'>
      <Input
        value={value}
        onChange={(e) => onChange(item, e.target.value)}
        placeholder={defaultNewTitle(item)}
        aria-label={`${item.name}の題名`}
        maxLength={500}
        className='min-w-0 flex-1'
      />
      <span
        title={item.sourcePath}
        className='w-44 shrink-0 truncate text-xs font-medium text-muted-foreground max-lg:hidden'
      >
        {importItemSummary(item)}
      </span>
      <ImportItemBadge item={item} />
    </div>
  );
});

interface Props {
  items: FolderImportItemDto[];
  edited: ReadonlyMap<number, string>;
  onChange: (item: FolderImportItemDto, title: string) => void;
  onLoadMore?: () => void;
}

/** 題名の一覧。ファイル名から読んだ題名を、必要なものだけ直す */
export function NewTitleList({ items, edited, onChange, onLoadMore }: Props) {
  return (
    <Virtuoso
      data={items}
      fixedItemHeight={44}
      computeItemKey={(_index, item) => item.id}
      endReached={onLoadMore}
      itemContent={(_index, item) => (
        <NewTitleRow
          item={item}
          value={edited.get(item.id) ?? defaultNewTitle(item)}
          onChange={onChange}
        />
      )}
    />
  );
}
