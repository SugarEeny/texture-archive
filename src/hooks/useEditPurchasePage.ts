import type { useEditPurchaseForm } from './useEditPurchaseForm';
import type { useEditFileSlots } from './useEditFileSlots';
import { purchaseOwnerError, purchaseOwnerPayload } from '../utils/purchaseOwner';
import { useEditPageBase } from './pageBase/useEditPageBase';

type FormState = ReturnType<typeof useEditPurchaseForm>;
type SlotState = ReturnType<typeof useEditFileSlots>;

export function useEditPurchasePage(form: FormState, slots: SlotState) {
  const base = useEditPageBase({
    form,
    slots,
    extraValidation: () => {
      const message = purchaseOwnerError(form.purchaseOwner);
      if (!message) return { ok: true };
      return {
        ok: false,
        setError: () => {
          form.setFormErrors((prev) => ({ ...prev, publisher: message }));
          form.setError('入力内容に不備があります');
        }
      };
    },
    buildPlatformSection: () => ({
      ...(form.seriesName.trim() ? { seriesName: form.seriesName.trim() } : { seriesName: '' }),
      // id があれば同名別人に付け替わらない。手入力で落ちていれば名前解決に任せる
      purchase: purchaseOwnerPayload(form.purchaseOwner)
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
