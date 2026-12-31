import { useMemo, useRef, type KeyboardEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '../../../lib/utils';
import type { TagInboxItem } from '../../../services/api/inboxTagsApi';
import { findSimilarTags, type TagMatchIndex } from '../../../utils/tagInbox/similarTags';
import { TagRowBody } from './TagRowBody';

export interface TagListSelection {
  active: boolean;
  selected: ReadonlySet<string>;
  toggle: (name: string) => void;
}

interface Props {
  items: readonly TagInboxItem[];
  matchIndex: TagMatchIndex;
  platformNames: ReadonlyMap<number, string>;
  /** 右パネルに出しているタグ。選択モード中・SP では null */
  currentName: string | null;
  onOpen: (item: TagInboxItem) => void;
  selection: TagListSelection;
  /** SP の一覧 → 詳細の導線（各行の「›」） */
  showChevron: boolean;
}

const rowId = (index: number) => `tag-row-${index}`;

type RowProps = Pick<Props, 'matchIndex' | 'platformNames' | 'showChevron'> & {
  id: string;
  item: TagInboxItem;
  current: boolean;
  /** 選択モードでなければ null */
  checked: boolean | null;
  onClick: () => void;
};

function TagInboxRow({
  id,
  item,
  matchIndex,
  platformNames,
  current,
  checked,
  onClick,
  showChevron
}: RowProps) {
  const similar = useMemo(() => findSimilarTags(matchIndex, item.name), [matchIndex, item.name]);
  const highlighted = current || checked === true;
  return (
    <div
      id={id}
      role='option'
      aria-selected={highlighted}
      onClick={onClick}
      className={cn(
        'flex min-h-15 cursor-pointer items-center gap-3 border-b border-border px-3 py-2',
        highlighted ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
      )}
    >
      {checked !== null && (
        // 行のクリックで切り替わるので、チェックは見た目だけ（二重に切り替えない）
        <Checkbox
          checked={checked}
          tabIndex={-1}
          aria-hidden
          className='pointer-events-none size-4.5 shrink-0'
        />
      )}
      <TagRowBody
        item={item}
        platformNames={platformNames}
        similarName={similar[0]?.name}
        selected={highlighted}
      />
      {showChevron && (
        <ChevronRight size={16} aria-hidden className='shrink-0 text-muted-foreground' />
      )}
    </div>
  );
}

/**
 * 未登録のタグの一覧（左）。数千件になりうるので仮想化する。
 * PC は ↑↓ で右パネルのタグを移す。選択モード中は行を押すとチェックが切り替わる。
 */
export function TagInboxList({
  items,
  matchIndex,
  platformNames,
  currentName,
  onOpen,
  selection,
  showChevron
}: Props) {
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const currentIndex =
    currentName === null ? -1 : items.findIndex(({ name }) => name === currentName);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (delta === 0 || currentIndex === -1) return;
    e.preventDefault();
    const next = Math.min(Math.max(currentIndex + delta, 0), items.length - 1);
    if (next === currentIndex) return;
    onOpen(items[next]);
    virtuosoRef.current?.scrollIntoView({ index: next });
  };
  const handleClick = (item: TagInboxItem) => {
    if (selection.active) return selection.toggle(item.name);
    onOpen(item);
    // 続けて ↑↓ が効くようにする。SP は詳細へ移るので動かさない
    if (!showChevron) containerRef.current?.focus();
  };

  return (
    <div
      ref={containerRef}
      role='listbox'
      aria-label='未登録のタグ'
      aria-multiselectable={selection.active}
      aria-activedescendant={currentIndex >= 0 ? rowId(currentIndex) : undefined}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className='h-full outline-none'
    >
      <Virtuoso
        ref={virtuosoRef}
        data={items}
        style={{ height: '100%' }}
        computeItemKey={(_, item) => item.name}
        itemContent={(index, item) => (
          <TagInboxRow
            id={rowId(index)}
            item={item}
            matchIndex={matchIndex}
            platformNames={platformNames}
            current={!selection.active && index === currentIndex}
            checked={selection.active ? selection.selected.has(item.name) : null}
            onClick={() => handleClick(item)}
            showChevron={showChevron && !selection.active}
          />
        )}
      />
    </div>
  );
}
