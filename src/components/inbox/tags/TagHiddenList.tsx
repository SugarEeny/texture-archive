import { Virtuoso } from 'react-virtuoso';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import type { TagListSelection } from './TagInboxList';
import { TagRowBody } from './TagRowBody';

interface Props {
  items: readonly TagInboxItem[];
  platformNames: ReadonlyMap<number, string>;
  selection: TagListSelection;
  busy: boolean;
  onRestore: (names: string[]) => void;
}

/** 「出さない」にしたタグの一覧。1 件ずつ、または選んでまとめて一覧に戻せる */
export function TagHiddenList({ items, platformNames, selection, busy, onRestore }: Props) {
  return (
    <Virtuoso
      data={items}
      style={{ height: '100%' }}
      computeItemKey={(_, item) => item.name}
      itemContent={(_, item) => (
        <div className='flex min-h-15 items-center gap-3 border-b border-border px-3 py-2'>
          {selection.active && (
            <Checkbox
              checked={selection.selected.has(item.name)}
              onCheckedChange={() => selection.toggle(item.name)}
              aria-label={`${item.name}を選択`}
              className='size-4.5 shrink-0'
            />
          )}
          <TagRowBody item={item} platformNames={platformNames} />
          {!selection.active && (
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={busy}
              onClick={() => onRestore([item.name])}
              className='shrink-0'
            >
              一覧に戻す
            </Button>
          )}
        </div>
      )}
    />
  );
}
