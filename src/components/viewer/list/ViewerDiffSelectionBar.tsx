/**
 * 責務: ギャラリー「差分」タブの選択モードの下部の帯。件数・解除と、選択への操作
 *       （グループから外す・まとめる）を並べる（選択モードのときだけ親が描く）
 * 利用元: ViewerDiffListBody（予定）
 * 依存: なし（表示のみ。選択の実体・まとめる/外すの実行は呼び出し元が持つ）
 * 注意: デザイン出典: キャンバス A-1。`mergeDisabled`（選択 2 件未満）/
 *       `removeDisabled`（選択にグループ所属ページが 1 つも無い）は呼び出し元が判定して渡す
 *       （このコンポーネントはページの中身を知らない）。`busy` 中は全ボタンを disabled にする
 *       （`ViewerAttributeBulkToolbar` と同じ作法）。SP（祖先の `@container` 幅が 48rem 未満）では
 *       `@max-3xl:` で 2 段に折る。
 */
import { Button } from '../../ui/button';

interface Props {
  count: number;
  onClear: () => void;
  onMerge: () => void;
  onRemove: () => void;
  mergeDisabled: boolean;
  removeDisabled: boolean;
  busy: boolean;
}

export function ViewerDiffSelectionBar({
  count,
  onClear,
  onMerge,
  onRemove,
  mergeDisabled,
  removeDisabled,
  busy
}: Props) {
  return (
    <div
      data-testid='diff-selection-bar'
      className='flex shrink-0 items-center justify-between gap-4 border-t border-border px-4 py-2 @max-3xl:flex-col @max-3xl:items-stretch @max-3xl:gap-2'
    >
      <div className='flex items-center gap-3 @max-3xl:justify-between'>
        <span className='text-sm font-medium'>
          選択中 <span className='tabular-nums'>{count}</span> ページ
        </span>
        <Button type='button' variant='ghost' size='sm' onClick={onClear} disabled={busy}>
          解除
        </Button>
      </div>
      <div className='flex items-center gap-2 @max-3xl:justify-end'>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          onClick={onRemove}
          disabled={busy || removeDisabled}
        >
          グループから外す
        </Button>
        <Button type='button' size='sm' onClick={onMerge} disabled={busy || mergeDisabled}>
          まとめる
        </Button>
      </div>
    </div>
  );
}
