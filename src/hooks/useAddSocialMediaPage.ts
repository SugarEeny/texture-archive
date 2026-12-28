import type { useAddSocialMediaForm } from './useAddSocialMediaForm';
import type { useFileSlots } from './useFileSlots';
import { useAddPageBase } from './pageBase/useAddPageBase';

type FormState = ReturnType<typeof useAddSocialMediaForm>;
type FilesState = ReturnType<typeof useFileSlots>;

export function useAddSocialMediaPage(form: FormState, files: FilesState) {
  const base = useAddPageBase({ form, files, withPriceInputs: false });
  return {
    isConfirmOpen: base.isConfirmOpen,
    setIsConfirmOpen: base.setIsConfirmOpen,
    selectedSlot: base.selectedSlot,
    handleClearFiles: base.handleClearFiles,
    handleOpenConfirm: base.handleOpenConfirm,
    handleConfirmed: base.handleConfirmed,
    successMessage: base.successMessage,
    setSuccessMessage: base.setSuccessMessage,
    savedCount: base.savedCount,
    setAfterCreate: base.setAfterCreate,
    setBeforeEnqueue: base.setBeforeEnqueue
  };
}
