import { Copy, Trash2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { BoxStyleFields } from './BoxStyleFields';
import { GroupFields, StackOrderRow, WidgetFields } from './SelectionFields';
import type { InnerCols } from './SelectionFields';
import {
  duplicateNode,
  findNode,
  findNodeOrder,
  fitGroupHeight,
  removeNode,
  reorderNode,
  updateGroup,
  updateNodeStyle,
  updateWidget
} from '../../../utils/dashboardFactory';
import type { ReorderMove } from '../../../utils/dashboardFactory';
import { WIDGET_TYPE_LABEL } from '../../../utils/dashboardLayers';
import { clampGroupToInnerRows, rescaleGroupForInnerCols } from '../../../utils/dashboardResize';
import type {
  BoxStyle,
  DashboardBody,
  DashboardCols,
  DashboardGroup,
  DashboardWidget
} from '../../../types/dashboard';

/**
 * 編集ドロワーの「選択中」タブ。選択されたグループ / ウィジェットの設定を出し分ける。
 * 入力欄の並び自体は SelectionFields に分けてあり、ここは body への書き戻しを受け持つ。
 *
 * 削除は確認を挟まない。ダッシュボードの部品は作り直しが軽く、確認ダイアログの方が
 * 編集のテンポを削ぐため（誤操作は Undo ではなく再追加で済む粒度）。
 */
interface Props {
  body: DashboardBody;
  cols: DashboardCols;
  selectedId: string | null;
  onBodyChange: (next: DashboardBody) => void;
  onSelect: (id: string | null) => void;
}

export function SelectionPanel({ body, cols, selectedId, onBodyChange, onSelect }: Props) {
  const found = selectedId ? findNode(body, selectedId) : null;

  if (!found || !selectedId) {
    return (
      <p className='rounded-xl bg-muted p-4 text-sm text-muted-foreground'>
        キャンバス上の要素を選ぶと、ここで設定できます
      </p>
    );
  }

  const style = found.kind === 'group' ? found.group.style : found.widget.style;
  const order = findNodeOrder(body, selectedId);

  const handleStyleChange = (next: BoxStyle) =>
    onBodyChange(updateNodeStyle(body, selectedId, next));
  const handlePatch = (patch: Partial<DashboardWidget>) =>
    onBodyChange(updateWidget(body, selectedId, patch));
  const handleDuplicate = () => onBodyChange(duplicateNode(body, selectedId, cols));
  const handleMove = (move: ReorderMove) => onBodyChange(reorderNode(body, selectedId, move));
  const handleTitleChange = (title: string) =>
    onBodyChange(updateGroup(body, selectedId, { title }));
  const handleFitHeight = () => onBodyChange(fitGroupHeight(body, selectedId));

  // 内側グリッドの形を変える操作は、中のウィジェット座標も一緒に作り直す
  // （updateGroup はメタしか触らないので、ここではグループごと差し替える）
  const group = found.kind === 'group' ? found.group : null;
  const applyGroup = (next: DashboardGroup) =>
    onBodyChange({ ...body, groups: body.groups.map((g) => (g.id === next.id ? next : g)) });

  /** 分解能が変わると座標の意味が変わる（12列の w=12 と 24列の w=12 は別物） */
  const handleInnerColsChange = (innerCols: InnerCols) => {
    if (!group) return;
    applyGroup({ ...rescaleGroupForInnerCols(group, group.innerCols, innerCols), innerCols });
  };

  /** 減らしたときだけ収める。増やす方向でははみ出しようがない */
  const handleInnerRowsChange = (innerRows: number) => {
    if (!group) return;
    const next: DashboardGroup = { ...group, innerRows };
    applyGroup(innerRows < group.innerRows ? clampGroupToInnerRows(next) : next);
  };

  const handleRemove = () => {
    onBodyChange(removeNode(body, selectedId));
    // 消えたものを選んだままにすると、次の追加先が決まらない
    onSelect(null);
  };

  return (
    <div className='space-y-4'>
      <div className='flex items-center justify-between gap-2'>
        <p className='text-sm font-medium'>
          {found.kind === 'group' ? 'グループ' : WIDGET_TYPE_LABEL[found.widget.type]}
        </p>
        <div className='flex items-center gap-1'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='gap-1'
            onClick={handleDuplicate}
          >
            <Copy className='h-4 w-4' />
            複製
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='gap-1 text-destructive'
            onClick={handleRemove}
          >
            <Trash2 className='h-4 w-4' />
            削除
          </Button>
        </div>
      </div>

      {/* 重なり順は複製 / 削除と同じ「箱そのもの」への操作なので、種別ごとの設定より前に置く */}
      {order && (
        <StackOrderRow
          index={order.index}
          total={order.total}
          scopeLabel={found.kind === 'group' ? 'キャンバス' : 'グループ'}
          onMove={handleMove}
        />
      )}

      {found.kind === 'group' ? (
        <GroupFields
          group={found.group}
          onTitleChange={handleTitleChange}
          onInnerColsChange={handleInnerColsChange}
          onInnerRowsChange={handleInnerRowsChange}
          onFitHeight={handleFitHeight}
        />
      ) : (
        <WidgetFields widget={found.widget} onPatch={handlePatch} />
      )}

      <div className='border-t border-border pt-4'>
        <BoxStyleFields value={style} onChange={handleStyleChange} />
      </div>
    </div>
  );
}
