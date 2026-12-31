import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UnifiedModal } from '@/components/UnifiedModal';
import { ModalScrollLayout } from '@/components/common/ModalScrollLayout';
import { MasterDialogHeading } from '@/components/master/MasterDialogHeading';
import { skipRecordIdOnOpen } from '@/components/master/recordIdFocus';
import { MasterDialogFooter } from '@/components/master/MasterDialogFooter/MasterDialogFooter';
import type { MasterDialogActions } from '@/components/master/MasterDialogFooter/types';
import { PanelSliderLayout } from '@/components/add-purchase/PanelSliderLayout';
import { TagCandidatePanel } from '@/components/add-purchase/TagCandidatePanel';
import { AliasChipPanel } from './AliasChipPanel';
import { TagAdultField } from './TagAdultField';
import { TagParentPanel } from './TagParentPanel';
import { useAliasChips } from '@/hooks/useAliasChips';
import { useTagImagePick } from '@/hooks/useTagImagePick';
import { entityIconUrl } from '@/utils/entityIconUrl';
import { TagImageField } from './TagImageField/TagImageField';
import { useTagFormState, type InitialValues, type SubmitData } from '@/hooks/useTagFormState';
import type { TagCategoryWithCount, TagDetail } from '@/services/api';
import { cn } from '@/lib/utils';
import { MODIFIED_BORDER } from '../common/modifiedStyles';
import { ClearableSelect } from '../common/ClearableSelect';
import { SelectItem } from '@/components/ui/select';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  categories: TagCategoryWithCount[];
  allTags: TagDetail[];
  initialValues?: InitialValues;
  onSubmit: (data: SubmitData) => Promise<void>;
  /** 保存・キャンセル以外の操作（統合・分割 / 削除）と、その失敗理由。ラベル・可否・実行はページが決める */
  actions?: MasterDialogActions;
}

export function TagFormDialog({
  open,
  onOpenChange,
  title,
  categories,
  allTags,
  initialValues,
  onSubmit,
  actions
}: Props) {
  const aliases = useAliasChips(initialValues?.aliases);
  // 編集の対象ごとに key で作り直される前提なので、初期画像はマウント時に固定される
  const image = useTagImagePick(
    initialValues ? entityIconUrl('tags', initialValues.id, initialValues.iconPath) : null
  );
  const {
    name,
    setName,
    categoryId,
    setCategoryId,
    adult,
    setAdult,
    filterText,
    setFilterText,
    selectedCategoryId,
    setSelectedCategoryId,
    isSubmitting,
    submitError,
    parentEntries,
    primaryId,
    candidateCategories,
    suggestions,
    handleTagClick,
    handleRemove,
    handleSetPrimary,
    hasChanges,
    isValid,
    handleSubmit
  } = useTagFormState({ categories, allTags, initialValues, onSubmit, aliases, image });

  // 保存の失敗は、ページが渡す操作の失敗（削除など）と同じ場所に出す
  const error = submitError ?? actions?.error ?? null;
  const footerActions: MasterDialogActions | undefined = error ? { ...actions, error } : actions;

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={onOpenChange}
      onOpenAutoFocus={skipRecordIdOnOpen}
      className='flex max-h-full w-full max-w-2xl flex-col'
    >
      <ModalScrollLayout
        footer={
          <MasterDialogFooter
            onCancel={() => onOpenChange(false)}
            onSave={handleSubmit}
            saveDisabled={!isValid || !hasChanges || isSubmitting}
            actions={footerActions}
          />
        }
      >
        <MasterDialogHeading title={title} recordId={initialValues?.id} />
        <div className='flex flex-col gap-4'>
          {/* 画像（編集時だけ。作成時はまだ id が無く、作品の候補も無い） */}
          {initialValues && (
            <div>
              <Label className='mb-1 block'>画像</Label>
              <TagImageField tagId={initialValues.id} tagName={initialValues.name} pick={image} />
            </div>
          )}

          {/* タイトル */}
          <div className='flex gap-4'>
            <div className='flex-1'>
              <Label className='mb-1 block'>タグ名</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='タグ名'
                className={cn(
                  initialValues && name.trim() !== initialValues.name && MODIFIED_BORDER
                )}
              />
            </div>
            {/* カテゴリー */}
            <div className='w-40'>
              <Label className='mb-1 block'>カテゴリー</Label>
              {/* 「未分類」は空の SelectItem では作れない（Radix が value='' を弾く）。
                root の value='' は合法なので placeholder に置き、外す導線は × に出す */}
              <ClearableSelect
                value={categoryId === null ? '' : String(categoryId)}
                onValueChange={(v) => setCategoryId(v === '' ? null : Number(v))}
                onClear={() => setCategoryId(null)}
                placeholder='未分類'
                triggerAriaLabel='カテゴリー'
                clearAriaLabel='カテゴリーを未分類に戻す'
                triggerClassName={cn(
                  'w-full',
                  initialValues && categoryId !== initialValues.categoryId && MODIFIED_BORDER
                )}
                contentClassName='z-[80]'
              >
                {categories.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.name}
                  </SelectItem>
                ))}
              </ClearableSelect>
            </div>
          </div>

          {/* 別名 */}
          <AliasChipPanel state={aliases} />

          <TagAdultField value={adult} onChange={setAdult} />

          {/* 親タグ選択（@container: PanelSliderLayout が 2 列 / 切り替えをこの幅で決める） */}
          <div className='@container'>
            <Label className='mb-2 block'>親タグ</Label>
            <PanelSliderLayout
              rightLabel='選択済み'
              rightCount={parentEntries.length}
              left={
                <TagCandidatePanel
                  categories={candidateCategories}
                  suggestions={suggestions}
                  selectedCategoryId={selectedCategoryId}
                  onCategoryChange={setSelectedCategoryId}
                  onTagClick={handleTagClick}
                  filterText={filterText}
                  onFilterChange={setFilterText}
                  tagPrefix='+ '
                />
              }
              right={
                <TagParentPanel
                  tags={parentEntries}
                  primaryId={primaryId}
                  onRemove={handleRemove}
                  onSetPrimary={handleSetPrimary}
                />
              }
            />
          </div>
        </div>
      </ModalScrollLayout>
    </UnifiedModal>
  );
}
