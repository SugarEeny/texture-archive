import { useState, useCallback } from 'react';
import { api, CreatePriceRecordInput } from '../services/api';
import { FileSlot } from '../utils/fileUtils';
import { useUploadQueue } from './useUploadQueue';
import { useAddFormBase } from './addForm/useAddFormBase';
import { runAddValidation } from './addForm/runAddValidation';
import { runAddSubmit } from './addForm/runAddSubmit';
import type { BeforeEnqueue } from './addForm/submitContent';
import { useSelectableEntityField } from './useSelectableEntityField';

export type { CreatorEntry } from './useCreatorForm';
export type { TagEntry } from './useTagForm';

export function useAddSubscriptionForm() {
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
  const [planName, setPlanName] = useState('');
  const [planId, setPlanId] = useState<number | ''>('');
  const [planTier, setPlanTier] = useState<number | ''>('');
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
    setPlanName('');
    setPlanId('');
    setPlanTier('');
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
        priceInputs,
        beforeSubmit: async () => {
          // planId 未設定で planName がある場合、先にプランを作成
          let resolvedPlanId: number | null = planId || null;
          if (!planId && planName.trim()) {
            // 作者が確定していれば id で作る。名前で作るとサーバが
            // creator.findFirst({ name }) で引くため、同名別人（Creator は
            // @@unique([name, distinguishingText])）では**先着1名の下**に作られる。
            // 読みは id で絞っているので、作った直後の候補にも現れず増殖する
            const newPlan = await api.createSubscriptionPlan({
              name: planName.trim(),
              tier: planTier || 1,
              ...(authorId != null ? { authorId } : { authorName: authorName.trim() })
            });
            resolvedPlanId = newPlan.id;
          }
          return resolvedPlanId;
        },
        buildPlatformSection: (resolvedPlanId: unknown) => ({
          subscription: {
            authorName: authorName.trim(),
            // authorId は number しか許されない（zod で nullable でない）ため、
            // 未確定のときはキーごと落としてサーバの名前解決に任せる
            ...(authorId != null ? { authorId } : {}),
            planId: resolvedPlanId as number | null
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
      planId,
      planName,
      planTier,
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
    planName,
    setPlanName,
    planId,
    setPlanId,
    planTier,
    setPlanTier,
    seriesName,
    setSeriesName,
    volNumber,
    setVolNumber,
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
