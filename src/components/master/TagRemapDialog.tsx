import { useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { UnifiedModal } from '@/components/UnifiedModal';
import { ModalScrollLayout } from '@/components/common/ModalScrollLayout';
import { TagCandidatePanel } from '@/components/add-purchase/TagCandidatePanel';
import { TagSelectedPanel } from '@/components/add-purchase/TagSelectedPanel';
import { PanelSliderLayout } from '@/components/add-purchase/PanelSliderLayout';
import { useTagRemapDialog } from '@/hooks/useTagRemapDialog';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import { useTagLabel } from '@/hooks/useTagLabel';
import type { TagCategoryWithCount, TagDetail, TagRemapOp, TagRemapPreview } from '@/services/api';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 統合・分割の元になるタグ。一覧の行から渡す */
  fromTag: TagDetail;
  categories: TagCategoryWithCount[];
  allTags: TagDetail[];
  onPreview: (op: TagRemapOp) => Promise<TagRemapPreview>;
  onApply: (op: TagRemapOp) => Promise<void>;
}

/**
 * タグの統合・分割ダイアログ。**入り口は1つ**にしている —
 * 「元タグ1つ → 引き継ぎ先 N 個」という同じ写像で、N=1 が統合・N≥2 が分割にあたる
 * （分割先に既存タグを選べば分割と統合を同時に行える）。
 *
 * undo が無いため、**下見（件数の確認）を通らないと実行ボタンが有効にならない**。
 * 写像を触ると下見は捨てられる（→ useTagRemapDialog）。
 */
export function TagRemapDialog({
  open,
  onOpenChange,
  fromTag,
  categories,
  allTags,
  onPreview,
  onApply
}: Props) {
  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);
  const tagLabel = useTagLabel();
  const s = useTagRemapDialog({
    fromTag,
    categories,
    allTags,
    onPreview,
    onApply,
    onDone: handleClose
  });
  const previewRef = useRevealOnChange<HTMLDivElement>(s.preview);

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={onOpenChange}
      // 誤操作で閉じると選び直しになるうえ、undo の無い操作なので背景クリックでは閉じない
      closeOnBackdropClick={false}
      className='@container flex max-h-[85vh] w-full max-w-2xl flex-col'
    >
      <ModalScrollLayout
        role='alertdialog'
        aria-modal='true'
        footer={
          <div className='flex flex-col gap-2'>
            {s.error && <p className='text-xs text-destructive'>{s.error}</p>}

            <div className='flex justify-end gap-2'>
              <Button variant='ghost' onClick={handleClose} disabled={s.isApplying}>
                キャンセル
              </Button>
              <Button variant='outline' onClick={s.runPreview} disabled={!s.canPreview}>
                件数を確認
              </Button>
              <Button variant='destructive' onClick={s.runApply} disabled={!s.canApply}>
                実行する
              </Button>
            </div>
          </div>
        }
      >
        <div className='flex flex-col gap-4'>
          <div>
            <h2 className='text-lg font-semibold'>タグの統合・分割</h2>
            <p className='mt-1 text-xs text-muted-foreground'>
              <span data-testid='tag-remap-from' className='font-medium text-foreground'>
                {tagLabel(fromTag)}
              </span>
              が付いている作品を、選んだタグへ引き継ぎます（引き継ぎ先が1つなら統合、2つ以上なら分割）。
              元のタグは削除され、取り消しはできません。
            </p>
          </div>

          <div>
            <Label className='mb-2 block'>引き継ぎ先</Label>
            <PanelSliderLayout
              rightLabel='引き継ぎ先'
              rightCount={s.targets.length}
              left={
                <TagCandidatePanel
                  categories={s.candidateCategories}
                  suggestions={s.suggestions}
                  selectedCategoryId={s.selectedCategoryId}
                  onCategoryChange={s.setSelectedCategoryId}
                  onTagClick={s.addTarget}
                  filterText={s.filterText}
                  onFilterChange={s.setFilterText}
                  tagPrefix='+ '
                />
              }
              right={<TagSelectedPanel tags={s.targets} onRemove={s.removeTargetAt} />}
            />
          </div>

          {s.showPrimaryPicker && (
            <div>
              <Label className='mb-1 block'>主たる引き継ぎ先</Label>
              <p className='mb-2 text-xs text-muted-foreground'>
                親子関係（階層）と、元のタグに付いていた別名は、ここで選んだタグだけへ引き継ぎます。
              </p>
              <RadioGroup
                aria-label='主たる引き継ぎ先'
                value={s.primaryId === null ? undefined : String(s.primaryId)}
                onValueChange={(v) => s.selectPrimary(Number(v))}
                className='auto-cols-max grid-flow-col gap-4'
              >
                {s.targets.map((t) => (
                  <label key={t.id} className='flex items-center gap-2 text-sm'>
                    <RadioGroupItem value={String(t.id)} aria-label={t.name} />
                    <span>{tagLabel(t)}</span>
                  </label>
                ))}
              </RadioGroup>
            </div>
          )}

          <label className='flex items-center gap-2 text-sm'>
            <Checkbox
              checked={s.keepAlias}
              onCheckedChange={(v) => s.toggleKeepAlias(v === true)}
              aria-label='元のタグ名を別名として残す'
            />
            <span>元のタグ名を別名として残す</span>
          </label>

          {s.preview && (
            <div
              ref={previewRef}
              className='space-y-1 rounded-lg border border-border bg-muted p-3 text-sm'
            >
              {/* moved だけ見せると「作品が減った」と誤解されるので merged と必ず並べる */}
              <p data-testid='tag-remap-moved'>
                引き継ぎ先に新しく増える作品の付与: <strong>{s.preview.totalMoved}</strong> 件
              </p>
              <p data-testid='tag-remap-merged'>
                すでに引き継ぎ先が付いていて重複として統合される付与:{' '}
                <strong>{s.preview.totalMerged}</strong> 件
              </p>
              {s.annotationTotals !== null && s.annotationTotals.total > 0 && (
                <p data-testid='tag-remap-annotation' className='text-xs text-muted-foreground'>
                  ページ単位のタグ（注釈）: 新しく増える {s.annotationTotals.moved} 件 /
                  重複として統合 {s.annotationTotals.merged} 件
                </p>
              )}
            </div>
          )}
        </div>
      </ModalScrollLayout>
    </UnifiedModal>
  );
}
