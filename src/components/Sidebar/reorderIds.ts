import { arrayMove } from '@dnd-kit/sortable';

/**
 * ドロップ後の id 配列を作る。どちらかが対象外（他人の行など）・同じ位置なら null。
 */
export function reorderIds(
  ids: readonly number[],
  activeId: number,
  overId: number
): number[] | null {
  const from = ids.indexOf(activeId);
  const to = ids.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return null;
  return arrayMove([...ids], from, to);
}
