import { memo, useMemo } from 'react';
import type { ReactNode } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { ListMusic, ListX } from 'lucide-react';
import { Button } from '../ui/button';
import { QueueRow } from './QueueRow';
import { commonTrackArtist } from '../../utils/audioTrackLabel';
import { queueRowId, type AudioQueueItem } from '../../utils/audioQueue';

export interface QueuePanelProps {
  queue: AudioQueueItem[];
  currentIndex: number;
  isMixed: boolean;
  onPlayAt: (index: number) => void;
  onRemove: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  /**
   * 「キューをクリア」。**省略するとボタン自体を出さない** —
   * プレイリストページのように「今の列を捨てる」が意味を持たない場所で
   * 押せないボタンを見せないため
   */
  onClear?: () => void;
  /** ヘッダー右側へ足す操作（キューをプレイリストとして保存する等） */
  headerExtra?: ReactNode;
  /** 行の data-testid。音声ビューアーの既存テストが 'audio-queue-row' を見ている */
  rowTestId?: string;
  /** 並べ替えを許すか。既定 true（他人の共有プレイリストを開いた時などに false にする） */
  sortable?: boolean;
  /** 曲ブックマーク済みの fileIndex。省略すると印欄を出さない */
  bookmarkedFileIndexes?: ReadonlySet<number>;
  /** 印を出す対象の作品（item.contentId が等しい行だけ） */
  bookmarkContentId?: number;
  onToggleBookmark?: (fileIndex: number) => void;
  /** 件数「N トラック」の後ろへ足す文言（例: 「 · ブックマーク済み 3」） */
  headerNote?: ReactNode;
}

/** memo 化: 親（音声ビューアー）が timeupdate で再描画されても、props が同じなら描き直さない */
export const QueuePanel = memo(function QueuePanel({
  queue,
  currentIndex,
  isMixed,
  onPlayAt,
  onRemove,
  onReorder,
  onClear,
  headerExtra,
  rowTestId,
  sortable = true,
  bookmarkedFileIndexes,
  bookmarkContentId,
  onToggleBookmark,
  headerNote
}: QueuePanelProps) {
  // distance/delay 制約でタップ再生・縦スクロールとドラッグを共存させる
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
  const ids = useMemo(() => queue.map(queueRowId), [queue]);
  // アーティストが揃っていれば行に出さない（全曲に同じ名前が並ぶのを避ける）。
  // null＝割れている＝コンピレーション等なので各行に出す
  const showTrackArtist = useMemo(() => commonTrackArtist(queue) === null, [queue]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) onReorder(from, to);
  };

  if (queue.length === 0) {
    // design_system §7.8 の空状態（アイコン28px + 何が無いか + どうすれば良いか）。
    // 「+ ボタン1つ」は置かない — このパネルはビューアーの重なりの中にあり、
    // 追加操作はどれも一度閉じる必要があるため、押せないボタンを見せることになる
    return (
      <div className='flex flex-col items-center gap-2 py-12 text-center'>
        <ListMusic className='size-7 text-muted-foreground' strokeWidth={1.5} />
        <p className='text-sm text-muted-foreground'>キューは空です</p>
        <p className='text-[11px] text-muted-foreground'>作品一覧やプレイリストから追加できます</p>
      </div>
    );
  }

  return (
    <div className='flex flex-col'>
      {/* 件数と操作の行。**どちらも無いときは丸ごと出さない** —
          プレイリストページは自前のヘッダーで件数を出すので、ここでも出すと二重になる */}
      {(onClear || headerExtra || headerNote) && (
        <div className='flex items-center justify-between gap-2 px-4 pt-3 pb-1'>
          {/* 件数側を縮める（狭い幅で headerNote が増えても操作ボタンは削らない） */}
          <span className='min-w-0 truncate text-xs text-muted-foreground'>
            {queue.length} トラック
            {headerNote}
          </span>
          <span className='flex shrink-0 items-center gap-1'>
            {headerExtra}
            {onClear && (
              <Button
                variant='ghost'
                size='sm'
                className='gap-1.5 text-muted-foreground'
                aria-label='キューをクリア'
                onClick={onClear}
              >
                <ListX className='size-4' />
                キューをクリア
              </Button>
            )}
          </span>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className='flex flex-col gap-0.5 p-2'>
            {queue.map((item, index) => (
              <QueueRow
                key={queueRowId(item)}
                item={item}
                index={index}
                isActive={index === currentIndex}
                isMixed={isMixed}
                sortable={sortable}
                showTrackArtist={showTrackArtist}
                onPlayAt={onPlayAt}
                onRemove={onRemove}
                testId={rowTestId}
                bookmarkedFileIndexes={bookmarkedFileIndexes}
                bookmarkContentId={bookmarkContentId}
                onToggleBookmark={onToggleBookmark}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
});
