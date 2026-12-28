import { useCallback, useRef, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { Inbox } from 'lucide-react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import { Button } from '@/components/ui/button';
import { CollectedRow } from './CollectedRow';
import type { CollectedItem } from '../../services/api/inboxApi';

/** 複数選択（削除用）。`useCollectedSelection` の一部を渡す。省略時は選択機能なし */
interface SelectionControls {
  active: boolean;
  isSelected: (id: number) => boolean;
  handleRowClick: (
    item: CollectedItem,
    index: number,
    allItems: CollectedItem[],
    event: ReactMouseEvent
  ) => boolean;
  toggle: (item: CollectedItem, index: number) => void;
  clear: () => void;
}

interface Props {
  items: CollectedItem[];
  selectedId: number | null;
  onSelect: (item: CollectedItem) => void;
  /** Enter（= 作品を作る）。選択モード中は無効 */
  onActivate: (item: CollectedItem) => void;
  /**
   * SP のマスター→ディテール導線。渡すと非選択モードの行クリックで onSelect → onOpen の順に
   * 呼び（フォーカスは移さない）、行末に「›」を出す。Enter も onActivate の代わりにこちらを呼ぶ
   */
  onOpen?: (item: CollectedItem) => void;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
  /** 現在の絞り込みでの総件数（読み込み済み件数ではない） */
  total: number;
  /** 呼び出し側が判定する空状態の理由。null なら通常のリストを描く */
  emptyReason: 'filtered' | 'none' | null;
  /** emptyReason==='filtered' のときだけ使う */
  onClearFilters?: () => void;
  /** 省略時は選択機能なし（既存の呼び出しをそのまま通す） */
  selection?: SelectionControls;
}

const ROW_HEIGHT = 56;
const ROW_ID_PREFIX = 'collected-row-';

/**
 * 採録一覧の仮想スクロールリスト（design_system §7.7: 仮想スクロール・行高固定・絞り込み/並べ替えは
 * 呼び出し側=CollectedHeaderBar（検索 + 絞り込みドロワー）が持つ）。↑↓ で選択を移し、Enter で作品を作る（onActivate）。
 * `selection` を渡すと複数選択（削除用）が有効になる: Space でカレント行をトグル、Esc で解除。
 * `onOpen` を渡すと SP のマスター→ディテール導線になる（行クリック・Enter で詳細画面を開く）
 */
export function CollectedList({
  items,
  selectedId,
  onSelect,
  onActivate,
  onOpen,
  hasMore,
  isLoadingMore,
  loadMore,
  total,
  emptyReason,
  onClearFilters,
  selection
}: Props) {
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // マウスで行を選んだ直後から ↑↓・Enter が効くよう、選択と同時にリスト本体へフォーカスを移す
  // （個々の行は tabIndex を持たないため、クリックだけでは role='listbox' へフォーカスが移らない）。
  // onOpen があるとき（SP のマスター→ディテール）はこの直後に画面遷移するため、フォーカスは移さない
  const handleRowSelect = useCallback(
    (item: CollectedItem) => {
      onSelect(item);
      if (onOpen) {
        onOpen(item);
      } else {
        containerRef.current?.focus();
      }
    },
    [onSelect, onOpen]
  );

  const moveSelection = useCallback(
    (delta: number) => {
      if (items.length === 0) return;
      const currentIndex = selectedId === null ? -1 : items.findIndex((i) => i.id === selectedId);
      const nextIndex = Math.min(Math.max(currentIndex + delta, 0), items.length - 1);
      if (nextIndex === currentIndex) return;
      onSelect(items[nextIndex]);
      virtuosoRef.current?.scrollIntoView({ index: nextIndex });
    },
    [items, selectedId, onSelect]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveSelection(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveSelection(-1);
      } else if (e.key === ' ' && selection) {
        // 既定では listbox がスクロールしてしまうため必ず止める
        e.preventDefault();
        const index = items.findIndex((i) => i.id === selectedId);
        if (index !== -1) selection.toggle(items[index], index);
      } else if (e.key === 'Escape' && selection?.active) {
        selection.clear();
      } else if (e.key === 'Enter') {
        // 選択モード中は Enter を無効化する（選択を抱えたまま追加ページへ飛ばさない）
        if (selection?.active) return;
        const current = items.find((i) => i.id === selectedId);
        if (current) (onOpen ?? onActivate)(current);
      }
    },
    [moveSelection, items, selectedId, onActivate, onOpen, selection]
  );

  // 行クリックの選択判定は modifier キー（Cmd/Ctrl/Shift）を要るため、role='option' の
  // onClick（item だけを受け取る `onSelect`）ではなく listbox 全体の capture で拾う。
  // チェックボックス自身のクリックは role='checkbox' を見て除外する（二重トグル防止）
  const handleListClickCapture = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!selection) return;
      const target = e.target as HTMLElement;
      if (target.closest('[role="checkbox"]')) return;
      const rowEl = target.closest<HTMLElement>(`[id^="${ROW_ID_PREFIX}"]`);
      if (!rowEl) return;
      const id = Number(rowEl.id.slice(ROW_ID_PREFIX.length));
      const index = items.findIndex((it) => it.id === id);
      if (index === -1) return;
      if (selection.handleRowClick(items[index], index, items, e)) {
        e.stopPropagation();
      }
    },
    [selection, items]
  );

  // 行ごとに新しい関数を作ると `CollectedRow` の memo が毎レンダー外れるので、
  // index の解決はここで行い、行へ渡すコールバックは1つに保つ
  const handleToggle = useCallback(
    (item: CollectedItem) => {
      if (!selection) return;
      const index = items.findIndex((it) => it.id === item.id);
      if (index !== -1) selection.toggle(item, index);
    },
    [selection, items]
  );

  if (emptyReason !== null) {
    return (
      <div className='flex flex-col items-center justify-center gap-2 py-16 text-center'>
        <Inbox className='size-7 text-muted-foreground' strokeWidth={1.5} />
        {emptyReason === 'filtered' ? (
          <>
            <p className='text-sm font-medium'>条件に合う採録がありません</p>
            <p className='text-sm text-muted-foreground'>絞り込みを外すと全件が並びます</p>
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='mt-1'
              onClick={onClearFilters}
            >
              絞り込みを外す
            </Button>
          </>
        ) : (
          <>
            <p className='text-sm font-medium'>採録はまだありません</p>
            <p className='text-sm text-muted-foreground'>ブラウザ拡張から投函すると並びます</p>
          </>
        )}
      </div>
    );
  }

  const selectionActive = selection?.active ?? false;
  const primaryFooterHint = onOpen
    ? selectionActive
      ? 'タップで選択'
      : 'タップして詳細を開く'
    : selectionActive
      ? 'space で選択 · Esc で解除'
      : '↑↓ で移動 · Enter で作品を作る';

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div
        ref={containerRef}
        role='listbox'
        aria-activedescendant={selectedId !== null ? `${ROW_ID_PREFIX}${selectedId}` : undefined}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onClickCapture={handleListClickCapture}
        className='min-h-0 flex-1 outline-none'
      >
        <Virtuoso
          ref={virtuosoRef}
          data={items}
          style={{ height: '100%' }}
          fixedItemHeight={ROW_HEIGHT}
          endReached={hasMore ? loadMore : undefined}
          itemContent={(_, row) => (
            <CollectedRow
              item={row}
              selected={row.id === selectedId}
              onSelect={handleRowSelect}
              selectionActive={selectionActive}
              checked={selection ? selection.isSelected(row.id) : false}
              onToggle={selection ? handleToggle : undefined}
              showChevron={Boolean(onOpen) && !selectionActive}
            />
          )}
        />
      </div>
      <p className='shrink-0 py-1.5 text-center text-[11px] font-medium text-muted-foreground'>
        {primaryFooterHint}
        {` · ${total} 件中 ${items.length} 件を表示`}
        {isLoadingMore && ' · 読み込み中…'}
      </p>
    </div>
  );
}
