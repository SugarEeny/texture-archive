import { useCallback, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '@/components/UnifiedModal';
import { ModalScrollLayout } from '@/components/common/ModalScrollLayout';
import { useEntityMergeDialog } from '@/hooks/useEntityMergeDialog';
import { MERGE_KIND_TEXT, mergeIntroText, type MergeCandidateEntity } from '@/utils/entityMerge';
import type { EntityMergeBody, EntityMergeKind, EntityMergePreview } from '@/services/api';
import { MergeCandidateList } from './MergeCandidateList';
import { MergeNameChoice } from './MergeNameChoice';
import { MergePreviewPanel } from './MergePreviewPanel';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: EntityMergeKind;
  /** 統合ボタンを押した行（消える側になる想定）。一覧の行から渡す */
  from: MergeCandidateEntity;
  /** 相手候補の全件（呼び出し側が With Usage 型から正規化して渡す） */
  candidates: MergeCandidateEntity[];
  /** 相手が決まっている入口（同じ人かもしれない組）で、はじめに選んでおく相手 */
  initialToId?: number;
  /** 別のモーダルの上に重ねて開くとき 'stacked' */
  layer?: ComponentProps<typeof UnifiedModal>['layer'];
  onPreview: (body: EntityMergeBody) => Promise<EntityMergePreview>;
  onApply: (body: EntityMergeBody) => Promise<EntityMergePreview>;
}

/**
 * クリエイター・出版社（サークル）・シリーズの統合ダイアログ（承認済みデザイン案 B）。
 *
 * `useTagRemapDialog` / `TagRemapDialog` と同じ考え方: undo が無いため
 * **下見（件数の確認）を通らないと実行ボタンが有効にならない**。相手や名前の選択を
 * 変えると下見は捨てられる（→ `useEntityMergeDialog`）。
 *
 * **状態のリセットは呼び出し側の責務**: `TagRemapDialog` と同じく、対象（`from`）が
 * 決まって初めて開ける操作なので、呼び出し側は対象がある時だけこのコンポーネントを
 * マウントし、`key={from.id}` を付けること。開き直すたびに内部状態（検索文字列・
 * 選択・下見結果等）を素で初期化したいので、ここでは reset 処理を持たない。
 */
export function EntityMergeDialog({
  open,
  onOpenChange,
  kind,
  from,
  candidates,
  initialToId,
  layer,
  onPreview,
  onApply
}: Props) {
  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);
  const merge = useEntityMergeDialog({
    kind,
    from,
    candidates,
    initialToId,
    onPreview,
    onApply,
    onDone: handleClose
  });

  const text = MERGE_KIND_TEXT[kind];
  // mergeIntroText は「from の名前 + 定型文」を1つの文字列で返す。定型文を二重管理しないため、
  // 先頭の from.name 部分だけを切り出して強調表示する（関数の戻り値は必ず fromName で始まる）
  const introSuffix = mergeIntroText(from.name).slice(from.name.length);

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={onOpenChange}
      layer={layer}
      // 誤操作で閉じると選び直しになるうえ undo の無い操作なので、背景クリックでは閉じない
      closeOnBackdropClick={false}
      className='@container flex max-h-[85vh] w-full max-w-2xl flex-col'
    >
      <ModalScrollLayout
        role='alertdialog'
        aria-modal='true'
        footer={
          <div className='flex flex-col gap-2'>
            {merge.error !== null && (
              <p role='alert' className='text-xs text-destructive'>
                {merge.error}
              </p>
            )}

            <div className='flex flex-col-reverse gap-2 @sm:flex-row @sm:justify-end'>
              <Button
                variant='ghost'
                className='w-full @sm:w-auto'
                onClick={handleClose}
                disabled={merge.isApplying}
              >
                キャンセル
              </Button>
              <Button
                variant='outline'
                className='w-full @sm:w-auto'
                onClick={merge.runPreview}
                disabled={!merge.canPreview}
              >
                件数を確認
              </Button>
              <Button
                variant='destructive'
                className='w-full @sm:w-auto'
                onClick={merge.runApply}
                disabled={!merge.canApply}
              >
                統合する
              </Button>
            </div>
          </div>
        }
      >
        <div className='flex flex-col gap-4'>
          <div>
            <h2 className='text-lg font-semibold'>{text.dialogTitle}</h2>
            <p className='mt-1 text-xs text-muted-foreground'>
              <span className='font-medium text-foreground'>{from.name}</span>
              {introSuffix}
            </p>
          </div>

          <MergeCandidateList
            kind={merge.kind}
            searchText={merge.searchText}
            setSearchText={merge.setSearchText}
            rankedCandidates={merge.rankedCandidates}
            selectedToId={merge.selectedToId}
            selectTarget={merge.selectTarget}
          />

          <MergeNameChoice
            kind={merge.kind}
            fromName={from.name}
            showNameChoice={merge.showNameChoice}
            keepName={merge.keepName}
            setKeepName={merge.setKeepName}
            selectedCandidate={merge.selectedCandidate}
          />

          <MergePreviewPanel kind={merge.kind} preview={merge.preview} />
        </div>
      </ModalScrollLayout>
    </UnifiedModal>
  );
}
