import { useCallback, useRef, type KeyboardEvent } from 'react';
import type { CreatorInboxItem } from '../../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import { creatorInboxKeyOf } from '../../../utils/creators/creatorInboxFilter';
import { CreatorInboxRow } from './CreatorInboxRow';

interface Props {
  /** 絞り込み済みのクリエイター（並びはサーバーの並びのまま） */
  items: readonly CreatorInboxItem[];
  /** 選択中のクリエイターのキー（`creatorInboxKeyOf`）。無ければ null */
  selectedKey: string | null;
  onSelect: (item: CreatorInboxItem) => void;
  /** SP の一覧 → 詳細の導線（各行の「›」） */
  showChevron?: boolean;
}

const rowId = (index: number) => `creator-row-${index}`;

/**
 * クリエイターの一覧（左ペイン）。listbox で、↑↓ で選択を動かせる。
 * 行を選んだらリスト本体へフォーカスを移し、続けて ↑↓ が効くようにする。
 * 件数は少ない（クリエイターごとに 1 行）ので仮想化しない。
 */
export function CreatorInboxList({ items, selectedKey, onSelect, showChevron = false }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedIndex =
    selectedKey === null ? -1 : items.findIndex((i) => creatorInboxKeyOf(i) === selectedKey);

  const handleSelect = useCallback(
    (item: CreatorInboxItem) => {
      onSelect(item);
      if (!showChevron) containerRef.current?.focus();
    },
    [onSelect, showChevron]
  );

  const move = useCallback(
    (delta: number) => {
      if (items.length === 0) return;
      const next = Math.min(Math.max(selectedIndex + delta, 0), items.length - 1);
      if (next === selectedIndex) return;
      onSelect(items[next]);
    },
    [items, selectedIndex, onSelect]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        move(-1);
      }
    },
    [move]
  );

  return (
    <div
      ref={containerRef}
      role='listbox'
      aria-label='クリエイター'
      aria-activedescendant={selectedIndex >= 0 ? rowId(selectedIndex) : undefined}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className='flex flex-col outline-none'
    >
      {items.map((item, index) => (
        <CreatorInboxRow
          key={creatorInboxKeyOf(item)}
          id={rowId(index)}
          item={item}
          selected={index === selectedIndex}
          onSelect={handleSelect}
          showChevron={showChevron}
        />
      ))}
    </div>
  );
}
