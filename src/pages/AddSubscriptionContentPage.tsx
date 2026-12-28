import { useAddSubscriptionForm } from '../hooks/useAddSubscriptionForm';
import { useFileSlots } from '../hooks/useFileSlots';
import { useNonImageZipSuggestion } from '../hooks/addForm/useNonImageZipSuggestion';
import { useContentTypeAutoSelect } from '../hooks/useContentTypeAutoSelect';
import { useAddSubscriptionPage } from '../hooks/useAddSubscriptionPage';
import { useAddFormCarryoverRestore } from '../hooks/useAddFormCarryoverRestore';
import { useAutoTitleFromFileName } from '../hooks/addForm/useAutoTitleFromFileName';
import { MainSubscriptionForm } from '../components/add-subscription/MainSubscriptionForm';
import { useAddContentHandlers } from '../components/add-content/useAddContentHandlers';
import { AddContentShell } from '../components/add-content/AddContentShell';

const ERROR_FIELD_IDS: Record<string, string> = {
  title: 'field-title',
  category: 'field-category',
  author: 'field-author'
};
const ERROR_FIELD_ORDER = ['title', 'category', 'author'];

export default function AddSubscriptionContentPage() {
  const form = useAddSubscriptionForm();
  const files = useFileSlots({
    contentTypeId: form.contentTypeId,
    masterData: form.masterData,
    setError: form.setError,
    onSlotEmpty: (slotId) => {
      if (slotId === 'main') form.setContentTypeId('');
    }
  });
  const nonImage = useNonImageZipSuggestion({
    error: form.error,
    setError: form.setError,
    setContentTypeId: form.setContentTypeId,
    files
  });
  const { compatibleContentTypes } = useContentTypeAutoSelect({
    masterData: form.masterData,
    fileSlots: files.fileSlots,
    contentTypeId: form.contentTypeId,
    setContentTypeId: nonImage.setContentTypeId,
    preferFiles: files.mainSlotZipHasNonImages === true
  });
  const page = useAddSubscriptionPage(form, files);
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
    publisherName: form.authorName,
    creators: form.creators.map((c) => ({
      name: c.name,
      role: form.masterData!.creatorTypes.find((t) => t.id === c.roleId)?.name
    })),
    tags: form.tags.map((t) => ({ name: t.name })),
    platformName: form.masterData.platforms.find((p) => String(p.id) === String(form.platformId))
      ?.name,
    subscriptionTier: form.planName || undefined,
    price: paidPriceInput?.price ?? null,
    currency: paidPriceInput?.currency,
    addedAt: new Date().toISOString()
  };

  return (
    <AddContentShell
      form={{
        ...form,
        setContentTypeId: nonImage.setContentTypeId,
        errorAction: nonImage.errorAction
      }}
      files={files}
      page={page}
      handlers={handlers}
      previewProps={previewProps}
      extraDirty={!!form.authorName.trim()}
      errorFieldOrder={ERROR_FIELD_ORDER}
      errorFieldIds={ERROR_FIELD_IDS}
      platformKind='subscription'
      compatibleContentTypes={compatibleContentTypes}
      mainFormSlot={({ carryoverSlot }) => (
        <MainSubscriptionForm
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
