import { useCallback } from 'react';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import { UnifiedModal } from '../UnifiedModal';
import { ModalScrollLayout } from '../common/ModalScrollLayout';
import { TagCategoryBrowser } from '../common/TagCategoryBrowser';
import { INTERPOLATION_OPTIONS } from '../viewer/viewerSettingsOptions';
import { useInterpolationRuleAddDialog } from '../../hooks/useInterpolationRuleAddDialog';
import { useTagLabel } from '../../hooks/useTagLabel';
import type { ImageInterpolation, ImageInterpolationRule } from '../../types/viewer';
import type { TagSuggestion } from '../../services/api';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** すでにルールがあるタグ。二重登録を防ぐため選べなくする */
  disabledTagIds: number[];
  onAdd: (rule: ImageInterpolationRule) => void;
}

/** 補間ルールを1件追加するダイアログ。タグを1つ選び、そのタグに当てる補間を決める。 */
export function InterpolationRuleAddDialog({ open, onOpenChange, disabledTagIds, onAdd }: Props) {
  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);
  const s = useInterpolationRuleAddDialog({ onAdd, onDone: handleClose });
  const tagLabel = useTagLabel();

  const getTagVariant = (tag: TagSuggestion) =>
    tag.id === s.selectedTag?.id ? ('include' as const) : ('default' as const);

  const handleInterpolationChange = (v: string) => s.setInterpolation(v as ImageInterpolation);

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      // タグを選び直すのが手間なので、背景クリックでは閉じない
      closeOnBackdropClick={false}
      className='flex max-h-[85vh] w-full max-w-xl flex-col'
    >
      <ModalScrollLayout
        role='alertdialog'
        aria-modal='true'
        footer={
          <div className='flex justify-end gap-2'>
            <Button variant='ghost' onClick={handleClose}>
              キャンセル
            </Button>
            <Button onClick={s.submit} disabled={!s.canAdd}>
              追加
            </Button>
          </div>
        }
      >
        <div className='flex flex-col gap-4'>
          <div>
            <h2 className='text-lg font-semibold'>補間ルールを追加</h2>
            <p className='mt-1 text-xs text-muted-foreground'>
              選んだタグが付いている作品を開いたとき、拡大時の補間を自動で切り替えます。
            </p>
          </div>

          <div>
            <Label className='mb-2 block'>タグ</Label>
            <TagCategoryBrowser
              categories={s.categories}
              suggestions={s.suggestions}
              selectedCategoryId={s.selectedCategoryId}
              onCategoryChange={s.setSelectedCategoryId}
              onTagClick={s.setSelectedTag}
              getTagVariant={getTagVariant}
              disabledTagIds={disabledTagIds}
              emptyText='タグが見つかりません'
            />
            <p className='mt-2 text-xs text-muted-foreground'>
              {s.selectedTag ? (
                <>
                  選択中:{' '}
                  <span className='font-medium text-foreground'>{tagLabel(s.selectedTag)}</span>
                </>
              ) : (
                'タグを1つ選んでください'
              )}
            </p>
          </div>

          <div>
            <Label className='mb-2 block'>このタグでの補間</Label>
            <RadioGroup
              aria-label='このタグでの補間'
              value={s.interpolation}
              onValueChange={handleInterpolationChange}
              className='flex gap-4'
            >
              {INTERPOLATION_OPTIONS.map((o) => (
                <label key={o.value} className='flex cursor-pointer items-center gap-2 text-sm'>
                  <RadioGroupItem value={o.value} aria-label={o.label} />
                  <span>{o.label}</span>
                </label>
              ))}
            </RadioGroup>
          </div>
        </div>
      </ModalScrollLayout>
    </UnifiedModal>
  );
}
