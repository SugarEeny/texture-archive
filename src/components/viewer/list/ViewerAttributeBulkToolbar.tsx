/**
 * 責務: ギャラリー「属性」タブの一括適用 UI（種別/単独表示の選択・適用・消去・進捗表示）
 * 利用元: ViewerAttributeListBody（予定）
 * 依存: utils/pageAttributeDisplay の COMIC_PAGE_TYPE_OPTIONS（表示ラベル）/
 *       hooks/viewer/usePageAttributeBulkApply の BulkTypeChoice / BulkSpreadChoice /
 *       BulkApplyProgress（型のみ。入力の組み立て buildBulkInput・実行そのものは呼び出し側の責務）/
 *       ViewerAttributeProgressBlock（進捗表示。文言はそちらへ集約）
 * 注意: 「{count} ページに適用」は選択 0 件 / 種別・単独表示とも keep（適用するものが無い）/
 *       実行中のいずれかで disabled にする。「消す」ボタンは呼び出し側が
 *       `CLEAR_TYPE_AND_SPREAD_INPUT`（type / doublePage の2キーだけ）を渡す運用を想定しており、
 *       章題は対象外。デザイン出典: 画面 A 承認案 A-1（一括ツールバー）。SP は `@max-3xl` で 2 段
 *       （選択群グリッド + 操作行）。切替は祖先 ViewerAttributeListBody の @container 幅。
 *       PC は無変更: 外側 `flex items-end gap-3` の下に `flex items-end gap-3` の wrapper を 2 枚
 *       入れても gap は 12px の並びのまま（群内 12 / 群間 12）でボックス位置は同一。
 *       消すボタンは SP で「消す」+ Eraser アイコンの短縮表示にし、アクセシブル名は
 *       `aria-label` で常に「種別と単独表示を消す」に固定する。
 */
import { Eraser } from 'lucide-react';
import { Button } from '../../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { COMIC_PAGE_TYPE_OPTIONS } from '../../../utils/pageAttributeDisplay';
import { ViewerAttributeProgressBlock } from './ViewerAttributeProgressBlock';
import type {
  BulkApplyProgress,
  BulkSpreadChoice,
  BulkTypeChoice
} from '../../../hooks/viewer/usePageAttributeBulkApply';

const SPREAD_OPTIONS: ReadonlyArray<{ value: BulkSpreadChoice; label: string }> = [
  { value: 'keep', label: '変更しない' },
  { value: 'auto', label: '自動' },
  { value: 'single', label: '単独表示' },
  { value: 'pair', label: '見開き可' }
];

interface Props {
  count: number;
  typeChoice: BulkTypeChoice;
  onTypeChange: (v: BulkTypeChoice) => void;
  spreadChoice: BulkSpreadChoice;
  onSpreadChange: (v: BulkSpreadChoice) => void;
  onApply: () => void;
  onClear: () => void;
  progress: BulkApplyProgress;
  onRetry: () => void;
}

export function ViewerAttributeBulkToolbar({
  count,
  typeChoice,
  onTypeChange,
  spreadChoice,
  onSpreadChange,
  onApply,
  onClear,
  progress,
  onRetry
}: Props) {
  const running = progress.status === 'running';
  const nothingToApply = typeChoice === 'keep' && spreadChoice === 'keep';

  return (
    <div
      data-testid='attribute-bulk-toolbar'
      className='flex shrink-0 items-end justify-between gap-4 border-t border-border px-4 pb-4 pt-3 @max-3xl:flex-col @max-3xl:items-stretch @max-3xl:gap-3'
    >
      <div className='flex items-end gap-3 @max-3xl:flex-col @max-3xl:items-stretch @max-3xl:gap-3'>
        <div
          data-testid='attribute-bulk-selects'
          className='flex items-end gap-3 @max-3xl:grid @max-3xl:grid-cols-2'
        >
          <div className='flex flex-col gap-2'>
            <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
              種別
            </span>
            <Select value={typeChoice} onValueChange={(v) => onTypeChange(v as BulkTypeChoice)}>
              <SelectTrigger
                size='sm'
                aria-label='種別'
                className='w-36 @max-3xl:w-full @max-3xl:h-9!'
              >
                <SelectValue />
              </SelectTrigger>
              {/* z-[80]: UnifiedModal のカード(z-70)より前面に出す（→ frontend-conventions.md） */}
              <SelectContent className='z-[80]'>
                <SelectItem value='keep'>変更しない</SelectItem>
                <SelectItem value='none'>未指定</SelectItem>
                {COMIC_PAGE_TYPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className='flex flex-col gap-2'>
            <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
              単独表示
            </span>
            <Select
              value={spreadChoice}
              onValueChange={(v) => onSpreadChange(v as BulkSpreadChoice)}
            >
              <SelectTrigger
                size='sm'
                aria-label='単独表示'
                className='w-36 @max-3xl:w-full @max-3xl:h-9!'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className='z-[80]'>
                {SPREAD_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div
          data-testid='attribute-bulk-actions'
          className='flex items-end gap-3 @max-3xl:items-center'
        >
          <Button
            type='button'
            size='sm'
            className='@max-3xl:h-10 @max-3xl:flex-1'
            onClick={onApply}
            disabled={count === 0 || nothingToApply || running}
          >
            {count} ページに適用
          </Button>

          <div
            data-testid='attribute-bulk-divider'
            className='h-8 w-px bg-border @max-3xl:hidden'
          />

          <Button
            type='button'
            variant='ghost'
            size='sm'
            aria-label='種別と単独表示を消す'
            className='@max-3xl:h-9 @max-3xl:gap-2'
            onClick={onClear}
            disabled={count === 0 || running}
          >
            {/* アイコンを Button の直下に置かない: buttonVariants の has-[>svg]:px-2.5 は
                display:none でも :has(> svg) にマッチするため、PC の左右余白が 12px→10px に変わる */}
            <span aria-hidden='true' className='@3xl:hidden'>
              <Eraser className='size-4' />
            </span>
            <span>
              <span className='@max-3xl:hidden'>種別と単独表示を</span>消す
            </span>
          </Button>
        </div>
      </div>

      <ViewerAttributeProgressBlock progress={progress} onRetry={onRetry} />
    </div>
  );
}
