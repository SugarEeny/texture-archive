/**
 * 責務: レイヤーパネルの D&D 経路（掴んだ行の記録・階層の絞り込み・離した結果の反映）
 * 利用元: `src/components/dashboard/editor/LayerPanel.tsx`
 * 依存: dashboardFactory.findNode / dashboardLayers.moveLayerNode / @dnd-kit/core
 * 注意: **並べ替えの計算そのものは持たない**。moveLayerNode に ID を渡すだけで、
 *       階層越えの拒否も向こうの「同じ body を返す」契約に乗る（下の handleDragEnd を参照）。
 */
import { useCallback, useState } from 'react';
import {
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DataRef,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core';
import { findNode } from '../utils/dashboardFactory';
import { moveLayerNode } from '../utils/dashboardLayers';
import type { DashboardBody } from '../types/dashboard';

/** dnd-kit の data は Record<string, any> なので、any を外へ漏らさずここで文字列に落とす */
function containerOf(data: DataRef | undefined): string | null {
  const value: unknown = data?.current?.container;
  return typeof value === 'string' ? value : null;
}

/**
 * 同じ階層の行だけを drop 候補にする。closestCenter は DndContext 内の**全** droppable から
 * 最近傍を返すので、絞らないとグループを掴んでいるのに別グループのウィジェット列へ
 * プレースホルダが飛ぶ。毎レンダー作ると DndContext が props 変化を拾い続けるため
 * モジュールレベルに置く。
 */
export const sameContainerCollision: CollisionDetection = (args) => {
  const container = containerOf(args.active.data);
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => containerOf(c.data) === container)
  });
};

interface Params {
  body: DashboardBody;
  onBodyChange: (next: DashboardBody) => void;
}

export function useLayerDnd({ body, onBodyChange }: Params) {
  // distance/delay 制約でクリック選択・縦スクロールとドラッグを共存させる（AudioQueuePanel と同構成）
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );

  /** ドラッグ中に掴んでいる行の階層。同じ階層以外を drop 不可にするために控える */
  const [dragging, setDragging] = useState<{ kind: 'group' | 'widget'; groupId: string } | null>(
    null
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const found = findNode(body, String(event.active.id));
      setDragging(found ? { kind: found.kind, groupId: found.group.id } : null);
    },
    [body]
  );

  const handleDragCancel = useCallback(() => setDragging(null), []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setDragging(null);
      const { active, over } = event;
      if (!over) return;
      const next = moveLayerNode(body, String(active.id), String(over.id));
      // 階層を越える移動は純粋関数が同じ body を返す = 保存する必要が無い
      if (next !== body) onBodyChange(next);
    },
    [body, onBodyChange]
  );

  /** 掴んだ行と違う階層は drop 対象から外す（no-op だと「入りそうに見えて入らない」） */
  const dropDisabled = useCallback(
    (kind: 'group' | 'widget', groupId: string) =>
      dragging !== null &&
      (dragging.kind !== kind || (kind === 'widget' && dragging.groupId !== groupId)),
    [dragging]
  );

  return { sensors, dropDisabled, handleDragStart, handleDragEnd, handleDragCancel };
}
