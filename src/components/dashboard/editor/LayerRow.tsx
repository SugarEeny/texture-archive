import { memo, type MouseEvent } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Folder,
  GripVertical,
  type LucideIcon
} from 'lucide-react';
import { cn } from '../../../lib/utils';
import { WIDGET_TYPE_ICON } from '../../../utils/dashboardLayers';
import type { LayerGroupNode, LayerWidgetNode } from '../../../utils/dashboardLayers';
import type { ReorderMove } from '../../../utils/dashboardFactory';

/**
 * レイヤーツリーの1行。グループ行とウィジェット行を**同じファイルに収める**:
 * 構造が同型なので、分けると useSortable の設定が2箇所に散り、片方だけ直す事故になる。
 *
 * 種別ごとに要る props が違う（展開できるのはグループだけ）ので判別ユニオンで表す。
 * 平らに並べて optional にすると、ウィジェット行に expanded を渡せてしまう。
 */
interface LayerRowBaseProps {
  isSelected: boolean;
  /** 最前面 / 最背面か。端では動かす先が無いのでボタンを無効化する */
  atFront: boolean;
  atBack: boolean;
  /** 掴んでいる行と階層が違う間は true。drop 対象から外して階層越えを見た目でも止める */
  dropDisabled: boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, move: ReorderMove) => void;
}

export type LayerRowProps = LayerRowBaseProps &
  (
    | { kind: 'group'; node: LayerGroupNode; expanded: boolean; onToggle: (id: string) => void }
    | { kind: 'widget'; node: LayerWidgetNode; groupId: string }
  );

/**
 * drop 候補を階層で絞るための目印（LayerPanel の collisionDetection が読む）。
 * グループ行はこの値、ウィジェット行は所属グループ ID を持つ。
 */
export const LAYER_GROUPS_CONTAINER = 'groups';

/** 上が最前面の並びなので、↑ が forward（前面へ）で正しい */
const MOVE_BUTTONS: { move: ReorderMove; suffix: string; Icon: LucideIcon }[] = [
  { move: 'forward', suffix: 'を前面へ', Icon: ChevronUp },
  { move: 'backward', suffix: 'を背面へ', Icon: ChevronDown }
];

/**
 * 行数ぶんだけ再描画が走る場所なので memo で包む。
 * 親は buildLayerTree を useMemo し、ハンドラを useCallback で安定させること。
 */
export const LayerRow = memo(function LayerRow(props: LayerRowProps) {
  const { kind, node, isSelected, atFront, atBack, dropDisabled, onSelect, onMove } = props;
  const Icon = kind === 'group' ? Folder : WIDGET_TYPE_ICON[node.type];
  // 見出しの無いグループはユーザーが名付けた行ではないので、ラベルを地の色まで落とす
  const dimLabel = kind === 'group' && node.isImplicit;
  const summary = kind === 'widget' ? node.summary : '';
  // 中身が無いグループは開いても何も出ないので、シェブロン自体を出さない
  const expandable = kind === 'group' && node.widgets.length > 0;

  // フックは常時呼び（Rules of Hooks）、階層が違う間だけ disabled にする。
  // **戻り値は必ずここで分解する**: `sortable.attributes` のようなプロパティ経由で読むと
  // react-hooks/refs が「render 中に ref を読んでいる」と連鎖誤検知して lint が落ちる
  // （setNodeRef を ref に渡した時点でオブジェクト全体が ref 扱いになる）。
  // viewer 配下はこの誤検知のため rule ごと off にしてあるが、ここは有効なので分解で避ける
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: node.id,
    disabled: dropDisabled,
    data: { container: kind === 'group' ? LAYER_GROUPS_CONTAINER : props.groupId }
  });

  const handleSelect = () => onSelect(node.id);

  /** 行クリック（選択）と兼ねないよう、行内のボタンは伝播を止める */
  const handleToggle = (e: MouseEvent) => {
    e.stopPropagation();
    if (props.kind === 'group') props.onToggle(node.id);
  };

  const handleMove = (e: MouseEvent, move: ReorderMove) => {
    e.stopPropagation();
    onMove(node.id, move);
  };

  return (
    <div
      ref={setNodeRef}
      data-testid='layer-row'
      // 選択行へのスクロールは親が querySelector で拾う（行ごとに ref を配らずに済む）。
      // false を文字列で出すと属性が付いたままになるので undefined で落とす
      data-layer-selected={isSelected ? 'true' : undefined}
      aria-current={isSelected ? 'true' : undefined}
      style={{
        transform: CSS.Transform.toString(transform),
        transition
      }}
      onClick={handleSelect}
      className={cn(
        'group flex cursor-pointer items-center gap-1.5 rounded-lg py-1.5 pr-1 pl-1.5 transition-colors select-none hover:bg-accent/50',
        isSelected && 'bg-accent',
        // ウィジェット行は1段下げる。グループ行のシェブロン幅より深くして、
        // 畳んだ行と開いた行の中身が見分けられるようにする
        kind === 'widget' && 'pl-7',
        isDragging && 'z-10 opacity-80 shadow-lg'
      )}
    >
      {kind === 'group' &&
        (expandable ? (
          <button
            type='button'
            aria-expanded={props.expanded}
            // 同じ文言の行が複数出るので、行名を含めないと読み上げでもテストでも一意にならない
            aria-label={`${node.label} を${props.expanded ? '折りたたむ' : '展開'}`}
            onClick={handleToggle}
            className='shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground'
          >
            {props.expanded ? (
              <ChevronDown className='h-3.5 w-3.5' />
            ) : (
              <ChevronRight className='h-3.5 w-3.5' />
            )}
          </button>
        ) : (
          // 中身の無いグループでもアイコンの位置を揃える
          <span className='w-[1.375rem] shrink-0' />
        ))}
      <Icon className='h-4 w-4 shrink-0 text-muted-foreground' />
      <span className='flex min-w-0 flex-1 items-baseline gap-1.5'>
        <span
          data-testid='layer-row-label'
          className={cn('truncate text-sm', dimLabel && 'text-muted-foreground')}
        >
          {node.label}
        </span>
        {summary && <span className='truncate text-xs text-muted-foreground'>{summary}</span>}
      </span>
      {/* 常時出すと行が賑やかすぎるので、ホバー / 選択 / キーボードフォーカスの時だけ見せる */}
      <span
        className={cn(
          'flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100',
          isSelected && 'opacity-100'
        )}
      >
        {MOVE_BUTTONS.map(({ move, suffix, Icon: MoveIcon }) => (
          <button
            key={move}
            type='button'
            aria-label={`${node.label} ${suffix}`}
            disabled={move === 'forward' ? atFront : atBack}
            onClick={(e) => handleMove(e, move)}
            className='rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30'
          >
            <MoveIcon className='h-3.5 w-3.5' />
          </button>
        ))}
      </span>
      {/* listeners は**つまみだけ**に付ける。行全体に付けると ↑↓ とシェブロンが押しにくい */}
      <button
        type='button'
        aria-label={`${node.label} を並べ替え`}
        className='shrink-0 cursor-grab touch-none rounded p-0.5 text-muted-foreground active:cursor-grabbing'
        onClick={(e) => e.stopPropagation()}
        {...attributes}
        {...listeners}
      >
        <GripVertical className='h-3.5 w-3.5' />
      </button>
    </div>
  );
});
