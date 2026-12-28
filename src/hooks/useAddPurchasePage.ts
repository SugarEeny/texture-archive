import type { CreatePriceRecordInput } from '../services/api';
import type { useAddPurchaseForm } from './useAddPurchaseForm';
import type { useFileSlots } from './useFileSlots';
import { useAddPageBase } from './pageBase/useAddPageBase';

type FormState = ReturnType<typeof useAddPurchaseForm>;
type FilesState = ReturnType<typeof useFileSlots>;

export function useAddPurchasePage(form: FormState, files: FilesState) {
  const base = useAddPageBase({ form, files, withPriceInputs: true });
  return {
    isConfirmOpen: base.isConfirmOpen,
    setIsConfirmOpen: base.setIsConfirmOpen,
    priceInputs: base.priceInputs as CreatePriceRecordInput[],
    setPriceInputs: base.setPriceInputs as (v: CreatePriceRecordInput[]) => void,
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
