import { useMemo } from 'react';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { LayerRow } from './LayerRow';
import type { ReorderMove } from '../../../utils/dashboardFactory';
import type { LayerGroupNode } from '../../../utils/dashboardLayers';

/**
 * レイヤーツリーの1枝（グループ行 + 展開中ならその中のウィジェット列）。
 *
 * 枝を分けているのは行数だけの都合ではない: **ウィジェット列の SortableContext は
 * グループごとに1つ**要る（グループ列と混ぜると別の階層へ drop できてしまう）ので、
 * 「1グループ = 1コンテキスト」をこのコンポーネントの単位そのものにしている。
 */
interface Props {
  group: LayerGroupNode;
  expanded: boolean;
  selectedId: string | null;
  /** 掴んでいる行がグループ以外なら true（この枝のグループ行を drop 対象から外す） */
  groupDropDisabled: boolean;
  /** 掴んでいる行がこのグループ内のウィジェットでなければ true */
  widgetDropDisabled: boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onMove: (id: string, move: ReorderMove) => void;
}

export function LayerGroupBranch({
  group,
  expanded,
  selectedId,
  groupDropDisabled,
  widgetDropDisabled,
  onSelect,
  onToggle,
  onMove
}: Props) {
  // group は親の buildLayerTree(useMemo) 由来なので、body が変わらない限り作り直さない
  const widgetIds = useMemo(() => group.widgets.map((w) => w.id), [group]);

  return (
    <li>
      <LayerRow
        kind='group'
        node={group}
        expanded={expanded}
        isSelected={group.id === selectedId}
        dropDisabled={groupDropDisabled}
        atFront={group.atFront}
        atBack={group.atBack}
        onSelect={onSelect}
        onToggle={onToggle}
        onMove={onMove}
      />
      {expanded && group.widgets.length > 0 && (
        <SortableContext items={widgetIds} strategy={verticalListSortingStrategy}>
          <ul className='space-y-0.5'>
            {group.widgets.map((widget) => (
              <li key={widget.id}>
                <LayerRow
                  kind='widget'
                  node={widget}
                  groupId={group.id}
                  isSelected={widget.id === selectedId}
                  dropDisabled={widgetDropDisabled}
                  atFront={widget.atFront}
                  atBack={widget.atBack}
                  onSelect={onSelect}
                  onMove={onMove}
                />
              </li>
            ))}
          </ul>
        </SortableContext>
      )}
    </li>
  );
}
