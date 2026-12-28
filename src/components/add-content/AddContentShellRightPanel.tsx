import type { ReactNode } from 'react';
import type { FileSlot } from '../../utils/fileUtils';
import type { MasterData, TagSuggestion, TagCategory } from '../../services/api';
import { VariantForm } from '../add-purchase/VariantForm';
import { FormFooter } from '../common/FormFooter';
import { FormPanel } from '../common/FormPanel';
import { ClearAllConfirmDialog } from './ClearAllConfirmDialog';
import { useClearAllWiring } from './useClearAllWiring';

interface RightPanelProps {
  selectedSlot: FileSlot;
  masterData: MasterData;
  variantErrors: Set<string>;
  clearVariantError: (id: string) => void;
  updateSlot: (id: string, changes: Partial<FileSlot>) => void;
  setSelectedSlotId: (id: string) => void;
  tags: { id: number | null; name: string; primaryParentTitle?: string | null }[];
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
  mainFormSlot: () => ReactNode;
  isSubmitting: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  /** 記事タブのエディタ。渡すと既存フォームは**外さず**隠す（金額などの入力中の state を残すため） */
  articlePanel?: ReactNode;
  /** 記事タブ中のフッター左 */
  footerLeading?: ReactNode;
  /** 最上部に置くもの（本体が記事のときの「情報 / 本文」） */
  topSlot?: ReactNode;
  /** 入力があるか。無いときは「すべてクリア」を無効にする */
  isDirty: boolean;
}

export function AddContentShellRightPanel({
  selectedSlot,
  masterData,
  variantErrors,
  clearVariantError,
  updateSlot,
  setSelectedSlotId,
  tags,
  allTags,
  tagCategories,
  mainFormSlot,
  isSubmitting,
  onCancel,
  onSubmit,
  articlePanel,
  footerLeading,
  topSlot,
  isDirty
}: RightPanelProps) {
  const clearAll = useClearAllWiring(isDirty);
  return (
    <FormPanel flushTop>
      {topSlot}
      {articlePanel && <div className='flex flex-col px-4 py-4'>{articlePanel}</div>}
      <div className={articlePanel ? 'hidden' : 'contents'}>
        {selectedSlot.type === 'variant' ? (
          <VariantForm
            slot={selectedSlot}
            masterData={masterData}
            hasError={variantErrors.has(selectedSlot.id)}
            onUpdate={(id, changes) => {
              updateSlot(id, changes);
              if (changes.contentTypeId) clearVariantError(id);
            }}
            mainTags={tags}
            allTags={allTags}
            tagCategories={tagCategories}
            className='rounded-none p-0'
          />
        ) : (
          mainFormSlot()
        )}
      </div>
      <FormFooter
        selectedSlot={selectedSlot}
        isSubmitting={isSubmitting}
        onCancel={onCancel}
        onSubmit={onSubmit}
        onBackToMain={() => setSelectedSlotId('main')}
        leadingSlot={footerLeading}
        onClearAll={clearAll.onClearAll}
        clearAllDisabled={clearAll.clearAllDisabled}
      />
      <ClearAllConfirmDialog {...clearAll.dialogProps} />
    </FormPanel>
  );
}
