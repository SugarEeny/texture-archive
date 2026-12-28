import { useCallback } from 'react';
import { isArchiveFile } from '../utils/fileUtils';
import { useAddPurchaseForm } from '../hooks/useAddPurchaseForm';
import { useFileSlots } from '../hooks/useFileSlots';
import { useNonImageZipSuggestion } from '../hooks/addForm/useNonImageZipSuggestion';
import { useContentTypeAutoSelect } from '../hooks/useContentTypeAutoSelect';
import { useAddPurchasePage } from '../hooks/useAddPurchasePage';
import { useAddFormCarryoverRestore } from '../hooks/useAddFormCarryoverRestore';
import { useAutoTitleFromFileName } from '../hooks/addForm/useAutoTitleFromFileName';
import { MainContentForm } from '../components/add-purchase/MainContentForm';
import { useAddContentHandlers } from '../components/add-content/useAddContentHandlers';
import { AddContentShell } from '../components/add-content/AddContentShell';

const ERROR_FIELD_IDS: Record<string, string> = {
  title: 'field-title',
  category: 'field-category',
  publisher: 'field-publisher'
};
const ERROR_FIELD_ORDER = ['title', 'category', 'publisher'];

export default function AddPurchaseContentPage() {
  const form = useAddPurchaseForm();
  const files = useFileSlots({
    contentTypeId: form.contentTypeId,
    masterData: form.masterData,
    setError: form.setError,
    onSlotEmpty: (slotId) => {
      if (slotId === 'main') form.setContentTypeId('');
    }
  });

  const handleContentTypeChange = useCallback(
    (id: string) => {
      // 書庫を複数持てるのは files だけ（ドロップ時の検査は形式が決まるまで通すので、ここで警告する）
      if (id && id !== 'files') {
        // ドロップ時の検査と同じくスロット単位で数える
        const archiveCount = Math.max(
          0,
          ...files.fileSlots.map((s) => s.files.filter((f) => isArchiveFile(f.name)).length)
        );
        if (archiveCount > 1) {
          form.setError(
            'その他ファイル以外の形式ではスロットのアーカイブは1つまでです。余分なファイルを削除してから選択してください。'
          );
        }
      }
      form.setContentTypeId(id);
    },
    [files.fileSlots, form]
  );

  // 画像以外入りの zip は「その他ファイル」へ寄せる（自動選択 + 手で画像系を選んだ時の案内）
  const nonImage = useNonImageZipSuggestion({
    error: form.error,
    setError: form.setError,
    setContentTypeId: handleContentTypeChange,
    files
  });

  const { compatibleContentTypes } = useContentTypeAutoSelect({
    masterData: form.masterData,
    fileSlots: files.fileSlots,
    contentTypeId: form.contentTypeId,
    setContentTypeId: nonImage.setContentTypeId,
    preferFiles: files.mainSlotZipHasNonImages === true
  });

  const page = useAddPurchasePage(form, files);
  const handlers = useAddContentHandlers(files);
  useAddFormCarryoverRestore(form, files);

  const mainSlot = files.fileSlots[0];
  const mainFileName = mainSlot?.files[0]?.name ?? mainSlot?.fileMetas?.[0]?.name;
  useAutoTitleFromFileName(mainFileName, form.title, form.setTitle);

  if (!form.masterData) {
    return (
      <div className='flex items-center justify-center h-full text-muted-foreground'>
        読み込み中...
      </div>
    );
  }

  const paidPriceInput = page.priceInputs.find((i) => i.priceType === 'paid');
  const previewProps = {
    title: form.title,
    contentTypeId: form.contentTypeId,
    contentTypeName: form.masterData.contentTypes.find((c) => c.id === form.contentTypeId)?.name,
    maturityRatingName: form.masterData.maturityRatings.find((m) => m.id === form.maturityRatingId)
      ?.name,
    score: form.score,
    seriesName: form.seriesName,
    // 今選んでいる種類の名前（サークルか作者）
    publisherName: form.purchaseOwner[form.purchaseOwnerKind].name,
    creators: form.creators.map((c) => ({
      name: c.name,
      role: form.masterData!.creatorTypes.find((t) => t.id === c.roleId)?.name
    })),
    tags: form.tags.map((t) => ({ name: t.name })),
    platformName: form.masterData.platforms.find((p) => String(p.id) === String(form.platformId))
      ?.name,
    price: paidPriceInput?.price ?? null,
    currency: paidPriceInput?.currency,
    addedAt: new Date().toISOString()
  };

  return (
    <AddContentShell
      // 作品形式は引き継ぎからも同じ経路（アーカイブ枚数の警告つき）を通す
      form={{
        ...form,
        setContentTypeId: nonImage.setContentTypeId,
        errorAction: nonImage.errorAction
      }}
      files={files}
      page={page}
      handlers={handlers}
      previewProps={previewProps}
      extraDirty={
        !!form.publisherName.trim() || !!form.purchaseAuthorName.trim() || !!form.seriesName.trim()
      }
      errorFieldOrder={ERROR_FIELD_ORDER}
      errorFieldIds={ERROR_FIELD_IDS}
      platformKind='purchase'
      compatibleContentTypes={compatibleContentTypes}
      mainFormSlot={({ carryoverSlot }) => (
        <MainContentForm
          form={{ ...form, setContentTypeId: nonImage.setContentTypeId }}
          masterData={form.masterData!}
          compatibleContentTypes={compatibleContentTypes}
          onPriceChange={page.setPriceInputs}
          mainFileName={mainFileName}
          carryoverSlot={carryoverSlot}
        />
      )}
    />
  );
}
