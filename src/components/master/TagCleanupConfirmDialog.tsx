import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';

interface Props {
  open: boolean;
  /** 実行する行数 = 送る写像の件数 */
  rowCount: number;
  /** 影響する作品付与の合計（選択行の usageCount の合計） */
  usageTotal: number;
  /** usageTotal のうちゴミ箱の作品への付与。1 以上なら内数を添える */
  trashedTotal: number;
  /** 実行前に新しく作られるタグの件数 */
  newTagCount: number;
  /** そのうち衣装（括弧の中）のカテゴリーで作るもの。作品名などが混ざることがあるので知らせる */
  newCostumes: { count: number; categoryName: string } | null;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 一括実行の確認。undo が無いので影響量を必ず提示する */
export function TagCleanupConfirmDialog({
  open,
  rowCount,
  usageTotal,
  trashedTotal,
  newTagCount,
  newCostumes,
  busy,
  onConfirm,
  onCancel
}: Props) {
  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={(v) => !v && onCancel()}
      // 誤操作で閉じると選び直しになるうえ、undo の無い操作なので背景クリックでは閉じない
      closeOnBackdropClick={false}
      className='w-full space-y-4 p-6 sm:max-w-md'
    >
      <div role='alertdialog' aria-modal='true'>
        <h2 className='text-lg font-semibold'>タグの一括整理を実行しますか？</h2>
        <p data-testid='tag-cleanup-confirm-summary' className='mt-2 text-sm text-muted-foreground'>
          {rowCount} 件のタグを分割・統合します。影響する作品の付与は合計 {usageTotal} 件
          {trashedTotal > 0 && `（うちゴミ箱 ${trashedTotal}件）`}です。
          {newTagCount > 0 && ` 分割先のタグを新しく ${newTagCount} 件作成します`}
          {newCostumes !== null &&
            newCostumes.count > 0 &&
            `（うち ${newCostumes.count} 件は「${newCostumes.categoryName}」）`}
          {newTagCount > 0 && '。'}
        </p>
        <p className='mt-2 text-xs text-muted-foreground'>
          元のタグは削除され、取り消しはできません（元のタグ名は、引き継ぎ先が 1
          つのときだけ別名として残ります）。
        </p>
        <div className='mt-4 flex justify-end gap-2'>
          <Button variant='outline' disabled={busy} onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant='destructive' disabled={busy} onClick={onConfirm}>
            実行する
          </Button>
        </div>
      </div>
    </UnifiedModal>
  );
}
