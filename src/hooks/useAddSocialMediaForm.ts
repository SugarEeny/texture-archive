import { useState, useCallback } from 'react';
import { FileSlot } from '../utils/fileUtils';
import { useUploadQueue } from './useUploadQueue';
import { useAddFormBase } from './addForm/useAddFormBase';
import { runAddValidation } from './addForm/runAddValidation';
import { runAddSubmit } from './addForm/runAddSubmit';
import type { BeforeEnqueue } from './addForm/submitContent';
import { useSelectableEntityField } from './useSelectableEntityField';

export type { CreatorEntry } from './useCreatorForm';
export type { TagEntry } from './useTagForm';

export function useAddSocialMediaForm() {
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

  const {
    name: authorName,
    id: authorId,
    setName: setAuthorName,
    select: selectAuthor
  } = useSelectableEntityField();
  const [seriesName, setSeriesName] = useState('');
  const [volNumber, setVolNumber] = useState('');

  const validate = useCallback(
    (
      fileSlots: FileSlot[],
      onValidationError?: () => void,
      onSlotError?: (slotId: string) => void
    ): boolean => {
      const extraErrors: Record<string, string> = {};
      if (!authorName.trim()) extraErrors.author = '作者名は必須です';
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
      authorName,
      setFormErrors,
      setError,
      setVariantErrors
    ]
  );

  const resetForm = useCallback(() => {
    setAuthorName('');
    setSeriesName('');
    setVolNumber('');
    resetCommonFields();
  }, [setAuthorName, resetCommonFields]);

  const handleSubmit = useCallback(
    async (
      fileSlots: FileSlot[],
      onValidationError?: () => void,
      thumbnailBlob?: Blob | null,
      onSuccess?: (id: number) => void | Promise<void>,
      // 価格記録の無いフォームなので使わない（AddFormLike の引数位置を合わせるための穴）
      _priceInputs?: unknown,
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
        seriesName: seriesName.trim() || undefined,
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
        buildPlatformSection: () => ({
          socialMedia: {
            authorName: authorName.trim(),
            // authorId は number しか許されない（zod で nullable でない）ため、
            // 未確定のときはキーごと落としてサーバの名前解決に任せる
            ...(authorId != null ? { authorId } : {})
          }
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
      base.contentTypeId,
      base.maturityRatingId,
      base.platformId,
      base.externalId,
      base.url,
      base.description,
      base.releaseDate,
      authorName,
      authorId,
      seriesName,
      volNumber,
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
    authorName,
    setAuthorName,
    authorId,
    selectAuthor,
    seriesName,
    setSeriesName,
    volNumber,
    setVolNumber,
    ...creatorForm,
    ...tagForm,
    relations: base.relations,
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
