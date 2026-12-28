import { useMemo, type ReactNode } from 'react';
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
import type { BookmarkListEntry } from './bookmarkListEntry';

interface Props {
  /** 並べ替えの対象（絞り込み前の全件。from / to はこの配列の添字） */
  entries: readonly BookmarkListEntry[];
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}

/**
 * 一覧の並べ替えの文脈（dnd-kit）。行の把手だけが掴めるので、行のタップ・縦スクロールとは干渉しない
 * （QueuePanel と同じセンサー設定）。絞り込み中は行側が useSortable を無効にするので、ここは常に包む。
 * 行は useSortable で自分の transform を受けるため、骨組み（ViewerBookmarkSplitLayout）の外側を包めばよい。
 */
export function BookmarkListSortable({ entries, onMove, children }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
  const ids = useMemo(() => entries.map((e) => e.id), [entries]);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(Number(active.id));
    const to = ids.indexOf(Number(over.id));
    if (from >= 0 && to >= 0) onMove(from, to);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}
