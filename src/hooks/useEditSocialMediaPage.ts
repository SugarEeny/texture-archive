import type { useEditSocialMediaForm } from './useEditSocialMediaForm';
import type { useEditFileSlots } from './useEditFileSlots';
import { useEditPageBase } from './pageBase/useEditPageBase';

type FormState = ReturnType<typeof useEditSocialMediaForm>;
type SlotState = ReturnType<typeof useEditFileSlots>;

export function useEditSocialMediaPage(form: FormState, slots: SlotState) {
  const base = useEditPageBase({
    form,
    slots,
    extraValidation: () =>
      form.authorName.trim()
        ? { ok: true }
        : {
            ok: false,
            setError: () => {
              form.setFormErrors((prev) => ({ ...prev, author: '作者名は必須です' }));
              form.setError('入力内容に不備があります');
            }
          },
    buildPlatformSection: () => ({
      ...(form.seriesName.trim() ? { seriesName: form.seriesName.trim() } : { seriesName: '' }),
      socialMedia: {
        authorName: form.authorName.trim(),
        // authorId は number しか許されない（zod で nullable でない）ため、
        // 未確定のときはキーごと落としてサーバの名前解決に任せる
        ...(form.authorId != null ? { authorId: form.authorId } : {})
      }
    })
  });
  return {
    isConfirmOpen: base.isConfirmOpen,
    setIsConfirmOpen: base.setIsConfirmOpen,
    handleOpenConfirm: base.handleOpenConfirm,
    handleConfirmed: base.handleConfirmed,
    thumbnailPreview: base.thumbnailPreview,
    setThumbnail: base.setThumbnail,
    setThumbnailFromPage: base.setThumbnailFromPage,
    setThumbnailFromFrame: base.setThumbnailFromFrame,
    clearThumbnail: base.clearThumbnail,
    thumbnailModified: base.thumbnailModified,
    resetThumbnail: base.resetThumbnail,
    thumbnailEntryName: base.thumbnailEntryName,
    setAfterSave: base.setAfterSave,
    setBeforeEnqueue: base.setBeforeEnqueue
  };
}
