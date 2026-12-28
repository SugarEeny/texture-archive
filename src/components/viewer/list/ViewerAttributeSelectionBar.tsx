/**
 * 責務: ギャラリー「属性」タブの選択状態を表す帯（全選択・解除・範囲選択・「なぞって選択」トグル）
 * 利用元: ViewerAttributeListBody
 * 依存: なし（表示 + 範囲入力欄のローカル状態のみ。選択そのものは呼び出し元の
 *       usePageSelection が持つ）/ lucide-react の Pointer（トグルアイコン）
 * 注意: 範囲の逆順（開始 > 終了）はそのまま onSelectRange に渡す。入れ替え・1..totalPages への
 *       クランプ・既存選択との和集合は呼び出し元（usePageSelection.selectRange）の責務なので
 *       ここでは行わない。範囲を選択したあとも入力欄はクリアしない（連続して別範囲を選びたい
 *       操作を優先する）。デザイン出典: 画面 A 承認案 A-1（選択バー）。SP（祖先
 *       ViewerAttributeListBody の @container 幅が 48rem 未満）では `@max-3xl:` で 2 段（件数 +
 *       全選択・解除、範囲）に折る。「なぞって選択」トグルはタッチ端末だけ（判定は呼び出し側の
 *       useCoarsePointer）で、全選択・解除と同じ左群の末尾に置く（左群の直下に別グループとして
 *       置くと `@max-3xl:justify-between` で 3 分割に散ってしまうため）。SP 1 行目は 件数 +
 *       全選択 + 解除 + 36px のトグルで収まる（313 / 326px）。ON は選択中の面
 *       （`bg-primary-soft` + `text-primary`）で表し、ghost の `hover:bg-accent` がその面を
 *       上書きしないよう hover も同色で打ち消す（TabChip と同じ理由）。
 */
import { useState } from 'react';
import { Pointer } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/button';

interface Props {
  count: number;
  totalPages: number;
  onSelectAll: () => void;
  onClear: () => void;
  onSelectRange: (from: number, to: number) => void;
  /** 「なぞって選択」トグルを描くか（pointer: coarse のときだけ true） */
  showSweepToggle: boolean;
  sweepMode: boolean;
  onSweepModeChange: (next: boolean) => void;
}

export function ViewerAttributeSelectionBar({
  count,
  totalPages,
  onSelectAll,
  onClear,
  onSelectRange,
  showSweepToggle,
  sweepMode,
  onSweepModeChange
}: Props) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const fromNum = Number(from);
  const toNum = Number(to);
  const rangeDisabled = from === '' || to === '' || Number.isNaN(fromNum) || Number.isNaN(toNum);

  return (
    // 帯には面を敷かない（§6.3）。border-b だけで内容と分ける
    <div
      data-testid='attribute-selection-bar'
      className='flex shrink-0 items-center justify-between gap-4 border-b border-border px-4 py-2 @max-3xl:flex-col @max-3xl:items-stretch @max-3xl:gap-2'
    >
      <div className='flex items-center gap-3 @max-3xl:justify-between'>
        <span className='text-sm font-semibold @max-3xl:whitespace-nowrap'>
          選択中 <span className='tabular-nums'>{count}</span> / {totalPages} ページ
        </span>
        <div className='flex gap-1'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='@max-3xl:h-9'
            onClick={onSelectAll}
          >
            全選択
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='@max-3xl:h-9'
            onClick={onClear}
            disabled={count === 0}
          >
            解除
          </Button>
          {showSweepToggle && (
            <Button
              type='button'
              variant='ghost'
              size='icon'
              aria-label='なぞって選択'
              title='なぞって選択'
              aria-pressed={sweepMode}
              onClick={() => onSweepModeChange(!sweepMode)}
              className={cn(
                sweepMode && 'bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary'
              )}
            >
              <Pointer />
            </Button>
          )}
        </div>
      </div>
      <div data-testid='attribute-range-row' className='flex items-center gap-2'>
        <span className='text-xs text-muted-foreground'>範囲</span>
        <input
          type='number'
          aria-label='開始ページ'
          min={1}
          max={totalPages}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className='w-14 rounded-lg border border-border bg-background px-2 py-1 text-sm @max-3xl:h-9 @max-3xl:min-w-0 @max-3xl:flex-1'
        />
        <span className='text-muted-foreground'>〜</span>
        <input
          type='number'
          aria-label='終了ページ'
          min={1}
          max={totalPages}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className='w-14 rounded-lg border border-border bg-background px-2 py-1 text-sm @max-3xl:h-9 @max-3xl:min-w-0 @max-3xl:flex-1'
        />
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='@max-3xl:h-9'
          onClick={() => onSelectRange(fromNum, toNum)}
          disabled={rangeDisabled}
        >
          選択
        </Button>
      </div>
    </div>
  );
}
