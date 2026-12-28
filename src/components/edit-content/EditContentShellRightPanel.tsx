import type {
  EditShellFormLike,
  EditShellSlotsLike,
  EditShellPageLike,
  EditFormShim,
  EditContentShellProps
} from './EditContentShellTypes';
import { EditFormCard } from './EditFormCard';
import { VariantForm } from '../add-purchase/VariantForm';
import { BasicInfoSection } from '../add-purchase/BasicInfoSection';
import { CreatorSection } from '../add-purchase/CreatorSection';
import { TagSection } from '../add-purchase/TagSection';
import { FormFooter } from '../common/FormFooter';
import { FormPanel } from '../common/FormPanel';

interface RightPanelProps {
  slots: EditShellSlotsLike;
  form: EditShellFormLike;
  compatibleContentTypes: EditContentShellProps['compatibleContentTypes'];
  platformTypeFilter: EditContentShellProps['platformTypeFilter'];
  extraSectionSlot: EditContentShellProps['extraSectionSlot'];
  diff: EditContentShellProps['diff'];
  page: Pick<EditShellPageLike, 'handleOpenConfirm'>;
  onCancel: () => void;
  scrollToFirstError: EditContentShellProps['scrollToFirstError'];
  /** 記事タブのエディタ。渡すと既存フォームは**外さず**隠す（入力中の state を残すため） */
  articlePanel?: React.ReactNode;
  /** 記事タブ中のフッター左 */
  footerLeading?: React.ReactNode;
  /** 最上部に置くもの（本体が記事のときの「情報 / 本文」） */
  topSlot?: React.ReactNode;
}

export function EditContentShellRightPanel({
  slots,
  form,
  compatibleContentTypes,
  platformTypeFilter,
  extraSectionSlot,
  diff,
  page,
  onCancel,
  scrollToFirstError,
  articlePanel,
  footerLeading,
  topSlot
}: RightPanelProps) {
  const fc: EditFormShim = {
    ...form,
    variantErrors: new Set<string>(),
    clearVariantError: () => {}
  };

  return (
    <FormPanel flushTop>
      {topSlot}
      {articlePanel && <div className='flex flex-col px-4 py-4'>{articlePanel}</div>}
      <div className={articlePanel ? 'hidden' : 'contents'}>
        {slots.selectedVariantFileSlot ? (
          <VariantForm
            slot={slots.selectedVariantFileSlot as Parameters<typeof VariantForm>[0]['slot']}
            initialSlot={
              (slots.initialVariantFileSlot as Parameters<typeof VariantForm>[0]['initialSlot']) ??
              undefined
            }
            compatibleContentTypes={slots.selectedVariantCompatibleContentTypes}
            contentTypeLocked={(slots.selectedVariantCompatibleContentTypes?.length ?? 2) <= 1}
            masterData={form.masterData}
            onUpdate={(id, changes) => {
              if (slots.existingSlots.find((s) => s.id === id))
                slots.updateExistingVariantSlot(id, changes);
              else slots.updateNewVariantSlot(id, changes);
            }}
            mainTags={form.tags}
            allTags={form.allTags}
            tagCategories={form.tagCategories}
            className='rounded-none p-0'
          />
        ) : (
          <EditFormCard>
            <BasicInfoSection
              form={fc}
              masterData={form.masterData}
              compatibleContentTypes={compatibleContentTypes}
              contentTypeLocked={form.content.path != null && compatibleContentTypes.length <= 1}
              platformTypeFilter={platformTypeFilter}
              modifiedFields={form.modifiedFields}
              onResetField={form.resetField}
            />
            {extraSectionSlot({
              fc,
              masterData: form.masterData,
              modifiedFields: form.modifiedFields,
              onResetField: form.resetField
            })}
            <CreatorSection
              form={fc}
              masterData={form.masterData}
              isModified={form.creatorsModified}
              onReset={form.resetCreatorsToInitial}
            />
            <TagSection
              form={fc}
              isModified={form.tagsModified}
              onReset={form.resetTagsToInitial}
            />
          </EditFormCard>
        )}
      </div>
      <FormFooter
        selectedSlot={
          (slots.selectedVariantFileSlot as Parameters<typeof FormFooter>[0]['selectedSlot']) ?? {
            id: 'main',
            type: 'main',
            files: [],
            label: '',
            contentTypeId: ''
          }
        }
        isSubmitting={form.isSubmitting}
        disabled={!diff.hasAnyChanges}
        onCancel={onCancel}
        onSubmit={() => page.handleOpenConfirm(() => scrollToFirstError(form.formErrors))}
        onBackToMain={() => slots.setSelectedSlotId(slots.existingSlots[0]?.id ?? 'main')}
        submitLabel='更新する'
        leadingSlot={footerLeading}
      />
    </FormPanel>
  );
}
