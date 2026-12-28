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
import { reorderIds } from './reorderIds';

interface Props {
  /** 並べ替え対象（自分の行）の id。他人の行はここに含めない */
  ids: number[];
  onReorder: (ids: number[]) => void;
  children: ReactNode;
}

/**
 * サイドバーの行を縦に並べ替える文脈（dnd-kit）。行全体を掴む:
 * PC は 8px 動かしたら開始（クリックで開く操作と両立）、タッチは長押し 250ms（縦スクロールと両立）。
 */
export function SidebarSortable({ ids, onReorder, children }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
  const items = useMemo(() => ids, [ids]);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const next = reorderIds(items, Number(active.id), Number(over.id));
    if (next) onReorder(next);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}
