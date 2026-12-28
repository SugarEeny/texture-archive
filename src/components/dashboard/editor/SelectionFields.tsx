import { BringToFront, ChevronDown, ChevronUp, SendToBack, type LucideIcon } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { ChoiceCardGroup } from '../../common/ChoiceCardGroup';
import { SettingValueStepper } from '../../contents/SettingValueStepper';
import { GROUP_INNER_COLS_OPTIONS } from '../../../types/dashboard';
import type { ReorderMove } from '../../../utils/dashboardFactory';
import type { DashboardGroup } from '../../../types/dashboard';
import { ContentListFields } from './fields/ContentListFields';
import { ContentSingleFields } from './fields/ContentSingleFields';
import { TextFields } from './fields/TextFields';
import { LinkFields } from './fields/LinkFields';
import type { WidgetFieldsProps } from './fields/types';

/**
 * 「選択中」タブに出す入力欄の並び（種別ごと）。**表示だけを持つ**。
 * どう body へ書き戻すかは SelectionPanel の責務で、ここは値と onChange しか知らない
 * （SelectionPanel が配線と行数の両方を抱えて膨らんだため切り出した）。
 */

export type InnerCols = DashboardGroup['innerCols'];

const INNER_COLS_OPTIONS = GROUP_INNER_COLS_OPTIONS.map((value) => ({
  value: String(value),
  label: `${value} 列`
}));

/**
 * 重なり順のボタン。**前面側から順に並べる**（上ほど手前）と、画面の奥行きと
 * ボタンの並びが一致して迷わない。矢印は1段ずつ、両端はレイヤー系アイコンで区別する。
 */
const ORDER_BUTTONS: { move: ReorderMove; label: string; Icon: LucideIcon; toFront: boolean }[] = [
  { move: 'front', label: '最前面へ', Icon: BringToFront, toFront: true },
  { move: 'forward', label: '前面へ', Icon: ChevronUp, toFront: true },
  { move: 'backward', label: '背面へ', Icon: ChevronDown, toFront: false },
  { move: 'back', label: '最背面へ', Icon: SendToBack, toFront: false }
];

/** index は 0 が最背面。「3 個中 1 番目」と数えれば奥から順に並ぶ */
function orderText(index: number, total: number, scopeLabel: string): string {
  if (total <= 1) return `${scopeLabel}内にこれだけ`;
  const edge = index >= total - 1 ? '（最前面）' : index <= 0 ? '（最背面）' : '';
  return `${scopeLabel}内 ${total} 個中 ${index + 1} 番目${edge}`;
}

/**
 * 重なり順の操作行。グループ / ウィジェットのどちらでも同じ形で出す。
 * z-index は持たず配列順そのものを動かすので、ここは「何番目か」だけを見せる。
 */
export function StackOrderRow({
  index,
  total,
  scopeLabel,
  onMove
}: {
  index: number;
  total: number;
  /** どこの中で前後するか（グループならキャンバス、ウィジェットなら所属グループ） */
  scopeLabel: string;
  onMove: (move: ReorderMove) => void;
}) {
  const atFront = index >= total - 1;
  const atBack = index <= 0;
  return (
    <div
      role='group'
      aria-label='重なり順'
      className='flex items-center justify-between gap-3 rounded-xl border border-border p-3'
    >
      <div className='min-w-0'>
        <p className='text-sm font-medium'>重なり順</p>
        <p className='text-xs text-muted-foreground'>{orderText(index, total, scopeLabel)}</p>
      </div>
      <div className='flex shrink-0 items-center gap-1'>
        {ORDER_BUTTONS.map(({ move, label, Icon, toFront }) => (
          <Button
            key={move}
            type='button'
            variant='outline'
            size='icon'
            aria-label={label}
            disabled={toFront ? atFront : atBack}
            onClick={() => onMove(move)}
          >
            <Icon className='h-4 w-4' />
          </Button>
        ))}
      </div>
    </div>
  );
}

/** 作品リストの設定。第1段では絞り込み条件（query）の編集 UI は持たない */
export function GroupFields({
  group,
  onTitleChange,
  onInnerColsChange,
  onInnerRowsChange,
  onFitHeight
}: {
  group: DashboardGroup;
  onTitleChange: (title: string) => void;
  onInnerColsChange: (innerCols: InnerCols) => void;
  onInnerRowsChange: (innerRows: number) => void;
  onFitHeight: () => void;
}) {
  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <Label htmlFor='dashboard-group-title'>見出し</Label>
        <Input
          id='dashboard-group-title'
          value={group.title ?? ''}
          placeholder='空欄なら見出しを出さない'
          onChange={(e) => onTitleChange(e.target.value)}
        />
      </div>
      <ChoiceCardGroup
        label='内側の列数'
        value={String(group.innerCols)}
        onChange={(v) => onInnerColsChange(Number(v) as InnerCols)}
        options={INNER_COLS_OPTIONS}
        description='中のウィジェットを並べるグリッドの細かさ（中身の大きさは変わらない）'
      />
      {/* 内側の行高はグループの高さ ÷ この行数。中身は常に箱をちょうど埋める */}
      <SettingValueStepper
        label='内側の行数'
        value={group.innerRows}
        min={1}
        max={48}
        onChange={onInnerRowsChange}
      />
      <Button type='button' variant='outline' className='w-full' onClick={onFitHeight}>
        高さを中身に合わせる
      </Button>
    </div>
  );
}

/**
 * 種別ごとの設定への振り分け。中身は `fields/` 配下に種別1ファイルずつ置く
 * （1ファイルに集めると種別を足すたびにここが膨らみ、並行して触ると必ず衝突するため）。
 */
export function WidgetFields({ widget, onPatch }: WidgetFieldsProps) {
  switch (widget.type) {
    case 'content-list':
      return <ContentListFields widget={widget} onPatch={onPatch} />;
    case 'content-single':
      return <ContentSingleFields widget={widget} onPatch={onPatch} />;
    case 'text':
      return <TextFields widget={widget} onPatch={onPatch} />;
    case 'link':
      return <LinkFields widget={widget} onPatch={onPatch} />;
  }
}
