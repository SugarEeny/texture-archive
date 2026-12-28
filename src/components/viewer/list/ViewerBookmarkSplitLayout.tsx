import { useCallback, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useBookmarkListSelection } from '../../../hooks/viewer/useBookmarkListSelection';
import { ViewerBookmarkListBar } from './ViewerBookmarkListBar';
import { ViewerBookmarkSheet, type SheetGrabHandlers } from './ViewerBookmarkSheet';

export interface BookmarkRowSlot {
  selected: boolean;
  current: boolean;
  /** 安定した参照（memo の行へそのまま渡せる） */
  onSelect: (id: number) => void;
}

/**
 * 詳細の描き分けに渡すもの。pane のときは onClose / grabHandlers が無く closeSheet は何もしない。
 * sheet のとき onClose = 下へ滑らせて閉じる / closeSheet = すぐ閉じる（上に別のモーダルを開く前など）
 */
export interface BookmarkDetailSlot {
  layout: 'pane' | 'sheet';
  onClose?: () => void;
  grabHandlers?: SheetGrabHandlers;
  closeSheet: () => void;
}

interface Props<T extends { id: number }> {
  /** 表示順に並べた一覧（id を持つ行なら何でもよい） */
  entries: T[];
  /** 今の位置に当たる行の id（無ければ null → 「現在地へ」を出さない） */
  currentId: number | null;
  orderLabel: string;
  /** 帯の左側の差し替え（省略時は「N 件 · 並び」）。音声の絞り込みが使う */
  listBarLeading?: ReactNode;
  /** 一覧の幅（PC）。SP では全幅 */
  listWidthClass: string;
  /** シートのスクリーンリーダー向け見出し */
  sheetTitle: string;
  renderRow: (entry: T, slot: BookmarkRowSlot) => ReactNode;
  renderDetail: (entry: T, slot: BookmarkDetailSlot) => ReactNode;
}

const noop = () => {};

/**
 * ブックマーク一覧 + 詳細の骨組み（画像・動画・音声で共用。行と詳細は呼び出し側が描く）。
 * PC = 左に一覧 + 右に詳細ペイン / SP（@max-3xl）= 一覧のみで、行を押すと下からシートが出る。
 * ルートが @container なので切り替えは置かれた場所の幅で決まる。
 * 開くたび未選択で始まる（選択は useBookmarkListSelection が id だけ持ち、消えた行は null 扱い）。
 */
export function ViewerBookmarkSplitLayout<T extends { id: number }>({
  entries,
  currentId,
  orderLabel,
  listBarLeading,
  listWidthClass,
  sheetTitle,
  renderRow,
  renderDetail
}: Props<T>) {
  const { selected, selectedId, sheetOpen, select, jumpTo, closeSheet } =
    useBookmarkListSelection(entries);
  const paneRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // 押した瞬間に詳細ペインが CSS で隠れていれば（SP）、ペインの代わりにシートを開く
  const handleSelect = useCallback(
    (id: number) => {
      const pane = paneRef.current;
      select(id, { sheet: pane != null && getComputedStyle(pane).display === 'none' });
    },
    [select]
  );

  const handleJumpCurrent = () => {
    if (currentId == null) return;
    listRef.current
      ?.querySelector(`[data-bookmark-id="${currentId}"]`)
      ?.scrollIntoView({ block: 'center' });
    jumpTo(currentId);
  };

  return (
    <div className='@container flex h-full min-h-0'>
      <div
        className={cn(
          'flex shrink-0 flex-col border-r border-border @max-3xl:w-full @max-3xl:border-r-0',
          listWidthClass
        )}
      >
        <ViewerBookmarkListBar
          count={entries.length}
          orderLabel={orderLabel}
          leading={listBarLeading}
          onJumpCurrent={currentId != null ? handleJumpCurrent : undefined}
        />
        <ul ref={listRef} className='min-h-0 flex-1 overflow-y-auto'>
          {entries.map((entry) =>
            renderRow(entry, {
              selected: entry.id === selectedId,
              current: entry.id === currentId,
              onSelect: handleSelect
            })
          )}
        </ul>
      </div>
      <div
        ref={paneRef}
        data-testid='bookmark-detail-pane'
        className='min-w-0 flex-1 @max-3xl:hidden'
      >
        {selected ? (
          renderDetail(selected, { layout: 'pane', closeSheet: noop })
        ) : (
          <div className='flex h-full items-center justify-center p-6 text-sm text-muted-foreground'>
            行を選ぶと詳細を表示します
          </div>
        )}
      </div>
      <ViewerBookmarkSheet
        open={sheetOpen && selected != null}
        title={sheetTitle}
        onClose={closeSheet}
      >
        {({ requestClose, grabHandlers }) =>
          selected &&
          renderDetail(selected, {
            layout: 'sheet',
            onClose: requestClose,
            grabHandlers,
            closeSheet
          })
        }
      </ViewerBookmarkSheet>
    </div>
  );
}
