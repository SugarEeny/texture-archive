import { useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/common/Tag';
import { UnifiedModal } from '@/components/UnifiedModal';
import { ModalScrollLayout } from '@/components/common/ModalScrollLayout';
import { PanelSliderLayout } from '@/components/add-purchase/PanelSliderLayout';
import { useDuplicateCompare, type DuplicateMode } from '@/hooks/useDuplicateCompare';
import { DUPLICATE_KIND_LABEL, formatMatchSummary } from '@/utils/duplicatePlan';
import { DuplicateApplyConfirmDialog } from './DuplicateApplyConfirmDialog';
import { DuplicateChoiceGroup } from './DuplicateChoiceGroup';
import { DuplicateLinkOptions } from './DuplicateLinkOptions';
import { DuplicateMergeDiffList } from './DuplicateMergeDiffList';
import { DuplicatePreviewSummary } from './DuplicatePreviewSummary';
import { DuplicateSideCard } from './DuplicateSideCard';
import type { DuplicatePair } from '@/types/duplicates';

const MODE_CHOICES: readonly { value: DuplicateMode; label: string }[] = [
  { value: 'link', label: '実体の共有' },
  { value: 'merge', label: '片方を削除' }
];

const MODE_HELP: Record<DuplicateMode, string> = {
  link: '片方のファイル実体だけを残し、もう片方はそれを参照。作品レコードは両方残るので購入記録は失われません。',
  merge: '片方を完全に削除して 1 件に。消える側にしか無い情報は項目ごとに採用を選べます。'
};

interface Props {
  pair: DuplicatePair;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 実行が成功したときだけ呼ばれる。閉じるのと再取得は呼び出し側の責務 */
  onDone: (message: string) => void;
}

/**
 * 重複ペアの比較と整理。**下見（件数の確認）を通らないと実行ボタンが有効にならない**
 *（undo が無いので、画面に出ている件数と実行内容がずれる状態を作らない）。
 * 残す側や操作の種類を変えると下見は捨てられる（→ `useDuplicateCompare`）。
 */
export function DuplicateCompareModal({ pair, open, onOpenChange, onDone }: Props) {
  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);
  const s = useDuplicateCompare({ pair, onDone });
  const fileCountMismatch = pair.a.fileCount !== pair.b.fileCount;

  return (
    <>
      <UnifiedModal
        open={open}
        onOpenChange={onOpenChange}
        // 誤操作で閉じると選び直しになるうえ、undo の無い操作なので背景クリックでは閉じない
        closeOnBackdropClick={false}
        className='@container flex max-h-[85vh] w-full max-w-3xl flex-col'
      >
        <ModalScrollLayout
          role='alertdialog'
          aria-modal='true'
          footer={
            <div className='flex flex-col gap-2'>
              {s.error !== null && (
                <p role='alert' className='text-xs text-destructive'>
                  {s.error}
                </p>
              )}

              <div className='flex justify-end gap-2'>
                <Button variant='ghost' onClick={handleClose} disabled={s.isApplying}>
                  キャンセル
                </Button>
                <Button
                  variant='outline'
                  onClick={() => void s.runPreview()}
                  disabled={!s.canPreview}
                >
                  下見
                </Button>
                {/* 確認ダイアログ側の「実行する」とは別の文言なので名前は衝突しない */}
                <Button variant='destructive' onClick={s.openConfirm} disabled={!s.canApply}>
                  実行
                </Button>
              </div>
            </div>
          }
        >
          <div className='flex flex-col gap-4'>
            <div>
              <h2 className='text-lg font-semibold'>重複の統合</h2>
              <div className='mt-1 flex flex-wrap items-center gap-2'>
                <Tag>{DUPLICATE_KIND_LABEL[pair.kind]}</Tag>
                {pair.samePlatform ? (
                  <Tag>同一プラットフォーム</Tag>
                ) : (
                  <Tag variant='accent'>
                    別プラットフォーム {pair.a.platformName ?? '未設定'} ↔{' '}
                    {pair.b.platformName ?? '未設定'}
                  </Tag>
                )}
                <span
                  data-testid='duplicate-compare-reason'
                  className='text-xs text-muted-foreground'
                >
                  {formatMatchSummary(pair)}
                </span>
              </div>
            </div>

            <PanelSliderLayout
              leftLabel='左の作品'
              rightLabel='右の作品'
              rightCount={0}
              left={
                <DuplicateSideCard
                  brief={pair.a}
                  kept={s.keepId === pair.a.id}
                  disabled={s.busy}
                  onSelectKeep={s.selectKeep}
                />
              }
              right={
                <DuplicateSideCard
                  brief={pair.b}
                  kept={s.keepId === pair.b.id}
                  disabled={s.busy}
                  onSelectKeep={s.selectKeep}
                />
              }
            />

            <div>
              <p className='mb-2 text-sm font-medium'>方法</p>
              <DuplicateChoiceGroup
                label='方法'
                value={s.mode}
                choices={MODE_CHOICES}
                disabled={s.busy}
                onChange={s.selectMode}
              />
              <p className='mt-1 text-xs text-muted-foreground'>{MODE_HELP[s.mode]}</p>
            </div>

            {s.mode === 'link' && (
              <DuplicateLinkOptions
                progress={s.progress}
                bookmarks={s.bookmarks}
                fileCountMismatch={fileCountMismatch}
                disabled={s.busy}
                onProgressChange={s.setProgress}
                onBookmarksChange={s.setBookmarks}
              />
            )}

            {s.mode === 'merge' &&
              (s.mergePreview !== null && s.mergePreview.ok ? (
                <DuplicateMergeDiffList
                  diff={s.mergePreview.diff}
                  adopt={s.adopt}
                  disabled={s.busy}
                  onChoose={s.chooseAdopt}
                />
              ) : (
                <p className='text-xs text-muted-foreground'>
                  下見をすると、項目ごとにどちらの値を採るか選べます。
                </p>
              ))}

            <DuplicatePreviewSummary linkPreview={s.linkPreview} mergePreview={s.mergePreview} />
          </div>
        </ModalScrollLayout>
      </UnifiedModal>

      <DuplicateApplyConfirmDialog
        open={s.isConfirmOpen}
        mode={s.mode}
        keepTitle={s.keep.title}
        dropTitle={s.drop.title}
        impact={s.impact}
        busy={s.isApplying}
        onConfirm={() => void s.runApply()}
        onCancel={s.closeConfirm}
      />
    </>
  );
}
