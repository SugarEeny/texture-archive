import { useState, useCallback } from 'react';
import { CreatePriceRecordInput } from '../services/api';
import { FileSlot } from '../utils/fileUtils';
import { useUploadQueue } from './useUploadQueue';
import { useAddFormBase } from './addForm/useAddFormBase';
import { runAddValidation } from './addForm/runAddValidation';
import { runAddSubmit } from './addForm/runAddSubmit';
import type { BeforeEnqueue } from './addForm/submitContent';
import { usePurchaseOwnerField } from './usePurchaseOwnerField';
import { purchaseOwnerError, purchaseOwnerPayload } from '../utils/purchaseOwner';
import type { PricePreset } from '../utils/pricePreset';

export type { CreatorEntry } from './useCreatorForm';
export type { TagEntry } from './useTagForm';

export function useAddPurchaseForm() {
  const { enqueueUpload } = useUploadQueue();
  const base = useAddFormBase();
  const {
    setError,
    setIsSubmitting,
    setFormErrors,
    setVariantErrors,
    creatorForm,
    tagForm,
    resetCommonFields
  } = base;

  const owner = usePurchaseOwnerField();
  const {
    value: purchaseOwner,
    setKind: setPurchaseOwnerKind,
    setPublisherName,
    selectPublisher,
    setPurchaseAuthorName,
    selectPurchaseAuthor,
    reset: resetOwner
  } = owner;
  const [seriesName, setSeriesName] = useState('');
  const [volNumber, setVolNumber] = useState<string>('');
  // 採録の金額を PurchaseInfoSection（ローカル state）へ流し込む鍵付きの値
  const [pricePreset, setPricePreset] = useState<PricePreset | null>(null);

  const validate = useCallback(
    (
      fileSlots: FileSlot[],
      onValidationError?: () => void,
      onSlotError?: (slotId: string) => void
    ): boolean => {
      const extraErrors: Record<string, string> = {};
      const ownerError = purchaseOwnerError(purchaseOwner);
      if (ownerError) extraErrors.publisher = ownerError;
      return runAddValidation({
        title: base.title,
        contentTypeId: base.contentTypeId,
        extraErrors,
        fileSlots,
        masterData: base.masterData,
        requireMainSlot: !base.allowEmptyMain,
        setFormErrors,
        setError,
        setVariantErrors,
        onValidationError,
        onSlotError
      });
    },
    [
      base.title,
      base.contentTypeId,
      base.allowEmptyMain,
      base.masterData,
      purchaseOwner,
      setFormErrors,
      setError,
      setVariantErrors
    ]
  );

  const resetForm = useCallback(() => {
    resetOwner({ kind: 'publisher', name: '', id: null });
    setPricePreset(null);
    setSeriesName('');
    setVolNumber('');
    resetCommonFields();
  }, [resetOwner, resetCommonFields]);

  const handleSubmit = useCallback(
    async (
      fileSlots: FileSlot[],
      onValidationError?: () => void,
      thumbnailBlob?: Blob | null,
      onSuccess?: (id: number) => void | Promise<void>,
      priceInputs?: CreatePriceRecordInput[],
      beforeEnqueue?: BeforeEnqueue
    ) => {
      await runAddSubmit({
        validate,
        isSubmitting: base.isSubmitting,
        setIsSubmitting,
        setError,
        title: base.title,
        score: base.score,
        volNumber: volNumber !== '' ? parseFloat(volNumber) : null,
        contentTypeId: base.contentTypeId,
        maturityRatingId: base.maturityRatingId,
        platformId: base.platformId,
        externalId: base.externalId,
        url: base.url,
        description: base.description,
        releaseDate: base.releaseDate,
        creators: creatorForm.creators,
        tags: tagForm.tags,
        relations: base.relations.items,
        fileSlots,
        thumbnailBlob,
        priceInputs,
        seriesName: seriesName.trim() || undefined,
        buildPlatformSection: () => ({
          purchase: purchaseOwnerPayload(purchaseOwner)
        }),
        enqueueUpload,
        beforeEnqueue,
        onValidationError,
        onSuccess,
        refreshMasterData: base.refreshMasterData
      });
    },
    [
      validate,
      base.isSubmitting,
      base.refreshMasterData,
      base.title,
      base.score,
      volNumber,
      base.contentTypeId,
      base.maturityRatingId,
      base.platformId,
      base.externalId,
      base.url,
      base.description,
      base.releaseDate,
      purchaseOwner,
      seriesName,
      creatorForm.creators,
      tagForm.tags,
      base.relations.items,
      enqueueUpload,
      setIsSubmitting,
      setError
    ]
  );

  return {
    masterData: base.masterData,
    isSubmitting: base.isSubmitting,
    error: base.error,
    setError: base.setError,
    title: base.title,
    setTitle: base.setTitle,
    score: base.score,
    setScore: base.setScore,
    contentTypeId: base.contentTypeId,
    setContentTypeId: base.setContentTypeId,
    maturityRatingId: base.maturityRatingId,
    setMaturityRatingId: base.setMaturityRatingId,
    platformId: base.platformId,
    setPlatformId: base.setPlatformId,
    externalId: base.externalId,
    setExternalId: base.setExternalId,
    url: base.url,
    setUrl: base.setUrl,
    description: base.description,
    setDescription: base.setDescription,
    releaseDate: base.releaseDate,
    setReleaseDate: base.setReleaseDate,
    purchaseOwner,
    purchaseOwnerKind: purchaseOwner.kind,
    setPurchaseOwnerKind,
    publisherName: purchaseOwner.publisher.name,
    setPublisherName,
    publisherId: purchaseOwner.publisher.id,
    selectPublisher,
    purchaseAuthorName: purchaseOwner.author.name,
    setPurchaseAuthorName,
    purchaseAuthorId: purchaseOwner.author.id,
    selectPurchaseAuthor,
    seriesName,
    setSeriesName,
    volNumber,
    setVolNumber,
    pricePreset,
    setPricePreset,
    // creator form
    ...creatorForm,
    // tag form
    ...tagForm,
    relations: base.relations,
    // validation
    formErrors: base.formErrors,
    setFormErrors: base.setFormErrors,
    variantErrors: base.variantErrors,
    clearVariantError: base.clearVariantError,
    setAllowEmptyMain: base.setAllowEmptyMain,
    validate,
    handleSubmit,
    resetForm
  };
}
