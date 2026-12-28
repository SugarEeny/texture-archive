import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DndContext } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { Button } from '../../ui/button';
import { LayerGroupBranch } from './LayerGroupBranch';
import { findNode, reorderNode } from '../../../utils/dashboardFactory';
import type { ReorderMove } from '../../../utils/dashboardFactory';
import { buildLayerTree } from '../../../utils/dashboardLayers';
import { sameContainerCollision, useLayerDnd } from '../../../hooks/useLayerDnd';
import type { DashboardBody } from '../../../types/dashboard';

/**
 * 編集ドロワーの「レイヤー」タブ。Figma 風のツリーで重なり順を見せる。
 *
 * 重なり順は z-index を持たず **配列順そのもの**（後ろほど手前）なので、一覧は
 * buildLayerTree が逆順にしたもの =「上が最前面」を素直に縦へ並べるだけでよい。
 * 並べ替えの計算は全て純粋関数（dashboardFactory / dashboardLayers）側、D&D の手順は
 * `useLayerDnd` 側にあり、ここに残すのは**展開状態**だけ。ここだけ外へ出さないのは、
 * 初期値・render 中比較・スクロール追従が「Radix Tabs がタブ切替でアンマウントする」
 * という1つの理由で噛み合っているため（下の expanded の注記を参照）。
 */
interface Props {
  body: DashboardBody;
  /** 重なりを許可しているか。false なら並べ替えても見た目が変わらないので注記を出す */
  allowOverlap: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBodyChange: (next: DashboardBody) => void;
  /** 「キャンバス設定へ」から呼ぶ。ドロワーのタブを切り替える */
  onGoToCanvas: () => void;
}

/** 選択中がウィジェットなら、その親グループ ID。グループ選択 / 未選択なら null */
function parentGroupId(body: DashboardBody, id: string | null): string | null {
  if (!id) return null;
  const found = findNode(body, id);
  return found?.kind === 'widget' ? found.group.id : null;
}

export function LayerPanel({
  body,
  allowOverlap,
  selectedId,
  onSelect,
  onBodyChange,
  onGoToCanvas
}: Props) {
  const tree = useMemo(() => buildLayerTree(body), [body]);
  // SortableContext の items は毎レンダー作り直すと差分検出が無駄に走るのでツリーと一緒に畳む
  const groupIds = useMemo(() => tree.map((g) => g.id), [tree]);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { sensors, dropDisabled, handleDragStart, handleDragEnd, handleDragCancel } = useLayerDnd({
    body,
    onBodyChange
  });

  /**
   * 展開状態。複数同時に開ける / localStorage には出さない（編集中だけの見え方）。
   *
   * **初期値を selectedId から作る**のが要点: ドロワーの Tabs（Radix）は非アクティブな
   * タブをアンマウントするので、「選択中タブで選ぶ → レイヤータブへ切り替える」と
   * このコンポーネントは新規マウントされる。そのとき下の「前回値と比較」は
   * prevSelectedId が同じ値で始まるため発火せず、選択行が畳まれたままになる。
   * forceMount で常時描画すると他パネルの取得まで走るので、初期値側で解決する。
   */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => {
    const parent = parentGroupId(body, selectedId);
    return new Set(parent ? [parent] : []);
  });

  // キャンバス側で中のウィジェットが選ばれたら、その親を開いて選択行を見せる。
  // useEffect 内の setState は react-hooks/set-state-in-effect に抵触するため、
  // 「render 中に前回値と比較して調整する」React 公式パターンで表現する
  // （DashboardEditorDrawer のタブ追従と同型）。
  const [prevSelectedId, setPrevSelectedId] = useState(selectedId);
  if (prevSelectedId !== selectedId) {
    setPrevSelectedId(selectedId);
    const parent = parentGroupId(body, selectedId);
    if (parent && !expanded.has(parent)) setExpanded(new Set(expanded).add(parent));
  }

  // 選択行が畳みの外 / 一覧の外にあると見えないので、見える位置まで寄せる。
  // state を触らないので effect で問題ない。展開が変わった直後も対象なので依存に入れる
  useEffect(() => {
    listRef.current?.querySelector('[data-layer-selected]')?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, expanded]);

  const handleToggle = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const handleSelect = useCallback((id: string) => onSelect(id), [onSelect]);

  const handleMove = useCallback(
    (id: string, move: ReorderMove) => onBodyChange(reorderNode(body, id, move)),
    [body, onBodyChange]
  );

  if (tree.length === 0) {
    return (
      <p className='rounded-xl bg-muted p-4 text-sm text-muted-foreground'>
        まだ何も置かれていません
      </p>
    );
  }

  return (
    <div ref={listRef} className='space-y-3'>
      {!allowOverlap && (
        <div className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
          <span>重なりは現在オフのため、並べ替えても見た目は変わりません。</span>
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0 text-xs'
            onClick={onGoToCanvas}
          >
            キャンバス設定へ
          </Button>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={sameContainerCollision}
        modifiers={[restrictToVerticalAxis]}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <SortableContext items={groupIds} strategy={verticalListSortingStrategy}>
          <ul className='space-y-0.5'>
            {tree.map((group) => (
              <LayerGroupBranch
                key={group.id}
                group={group}
                expanded={expanded.has(group.id)}
                selectedId={selectedId}
                groupDropDisabled={dropDisabled('group', group.id)}
                widgetDropDisabled={dropDisabled('widget', group.id)}
                onSelect={handleSelect}
                onToggle={handleToggle}
                onMove={handleMove}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}
