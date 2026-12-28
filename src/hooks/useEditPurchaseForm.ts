import { useState, useEffect, useCallback, useMemo } from 'react';
import { useEditFormBase } from './editForm/useEditFormBase';
import { extractCommonInitial } from './editForm/extractCommonInitial';
import { diffCommonFields } from './editForm/diffCommonFields';
import { buildCommonResetMap } from './editForm/buildCommonResetMap';
import { usePurchaseOwnerField } from './usePurchaseOwnerField';
import { isPurchaseOwnerModified, type PurchaseOwnerInitial } from '../utils/purchaseOwner';
import type { CreatorEntry } from './useCreatorForm';
import type { TagEntry } from './useTagForm';

export type { CreatorEntry, TagEntry };

export type ModifiableField =
  | 'title'
  | 'contentTypeId'
  | 'maturityRatingId'
  | 'platformId'
  | 'releaseDate'
  | 'score'
  | 'externalId'
  | 'url'
  | 'description'
  | 'purchaseOwner'
  | 'seriesName'
  | 'volNumber';

/** 保存済みの持ち主。購入の作者の id があれば作者、無ければサークル */
function purchaseOwnerInitialOf(content: {
  publisherName: string;
  publisherId: number | null;
  purchaseAuthorName?: string;
  purchaseAuthorId?: number | null;
}): PurchaseOwnerInitial {
  if (content.purchaseAuthorId != null) {
    return {
      kind: 'author',
      name: content.purchaseAuthorName ?? '',
      id: content.purchaseAuthorId
    };
  }
  return { kind: 'publisher', name: content.publisherName, id: content.publisherId };
}

export function useEditPurchaseForm(id: number) {
  const base = useEditFormBase(id);
  const { content, creatorForm, tagForm } = base;

  const {
    value: purchaseOwner,
    setKind: setPurchaseOwnerKind,
    setPublisherName,
    selectPublisher,
    setPurchaseAuthorName,
    selectPurchaseAuthor,
    reset: resetOwner
  } = usePurchaseOwnerField();
  const [seriesName, setSeriesName] = useState('');
  const [volNumber, setVolNumber] = useState('');

  const [initialValues, setInitialValues] = useState<{
    title: string;
    score: number | null;
    contentTypeId: string;
    maturityRatingId: string;
    platformId: number | '';
    externalId: string;
    url: string;
    description: string;
    releaseDate: string;
    purchaseOwner: PurchaseOwnerInitial;
    seriesName: string;
    volNumber: string;
    tags: TagEntry[];
    creators: CreatorEntry[];
  } | null>(null);

  useEffect(() => {
    if (!content || !base.isLoaded || base.initialized) return;
    const commonInitial = extractCommonInitial(content, base.masterDataRaw);
    base.initializeCommonFromContent(content, base.masterDataRaw);
    const ownerInitial = purchaseOwnerInitialOf(content);
    resetOwner(ownerInitial);
    setSeriesName(content.seriesTitle);
    const volNumberStr = content.volNumber != null ? String(content.volNumber) : '';
    setVolNumber(volNumberStr);
    setInitialValues({
      ...commonInitial,
      purchaseOwner: ownerInitial,
      seriesName: content.seriesTitle,
      volNumber: volNumberStr
    });
    base.setInitialized(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, base.isLoaded, base.initialized]);

  const modifiedFields = useMemo<Set<ModifiableField>>(() => {
    if (!initialValues) return new Set();
    const fields = new Set<ModifiableField>([
      ...diffCommonFields(
        {
          title: base.title,
          score: base.score,
          contentTypeId: base.contentTypeId,
          maturityRatingId: base.maturityRatingId,
          platformId: base.platformId,
          externalId: base.externalId,
          url: base.url,
          description: base.description,
          releaseDate: base.releaseDate
        },
        initialValues
      )
    ]);
    if (isPurchaseOwnerModified(purchaseOwner, initialValues.purchaseOwner))
      fields.add('purchaseOwner');
    if (seriesName !== initialValues.seriesName) fields.add('seriesName');
    if (volNumber !== initialValues.volNumber) fields.add('volNumber');
    return fields;
  }, [
    base.title,
    base.score,
    base.contentTypeId,
    base.maturityRatingId,
    base.platformId,
    base.externalId,
    base.url,
    base.description,
    base.releaseDate,
    purchaseOwner,
    seriesName,
    volNumber,
    initialValues
  ]);

  // 同名別人への差し替えを取りこぼさないよう、比較キーに id を混ぜる
  const creatorsModified = useMemo(() => {
    if (!initialValues) return false;
    const key = (c: CreatorEntry) => `${c.id ?? 'new'}:${c.name}:${c.roleId}`;
    const initSet = new Set(initialValues.creators.map(key));
    const curr = creatorForm.creators;
    if (curr.length !== initialValues.creators.length) return true;
    return curr.some((c) => !initSet.has(key(c)));
  }, [creatorForm.creators, initialValues]);

  const tagsModified = useMemo(() => {
    if (!initialValues) return false;
    const initSet = new Set(initialValues.tags.map((t) => t.name));
    const curr = tagForm.tags;
    if (curr.length !== initialValues.tags.length) return true;
    return curr.some((t) => !initSet.has(t.name));
  }, [tagForm.tags, initialValues]);

  const { setCreators } = creatorForm;
  const resetCreatorsToInitial = useCallback(() => {
    if (initialValues) setCreators(initialValues.creators);
  }, [initialValues, setCreators]);

  const { setTags } = tagForm;
  const resetTagsToInitial = useCallback(() => {
    if (initialValues) setTags(initialValues.tags);
  }, [initialValues, setTags]);

  const resetField = useCallback(
    (field: string) => {
      if (!initialValues) return;
      const m: Record<string, () => void> = {
        ...buildCommonResetMap(initialValues, {
          setTitle: base.setTitle,
          setScore: base.setScore,
          setContentTypeId: base.setContentTypeId,
          setMaturityRatingId: base.setMaturityRatingId,
          setPlatformId: base.setPlatformId,
          setExternalId: base.setExternalId,
          setUrl: base.setUrl,
          setDescription: base.setDescription,
          setReleaseDate: base.setReleaseDate
        }),
        purchaseOwner: () => resetOwner(initialValues.purchaseOwner),
        seriesName: () => setSeriesName(initialValues.seriesName),
        volNumber: () => setVolNumber(initialValues.volNumber)
      };
      m[field]?.();
    },
    [
      initialValues,
      resetOwner,
      base.setTitle,
      base.setScore,
      base.setContentTypeId,
      base.setMaturityRatingId,
      base.setPlatformId,
      base.setExternalId,
      base.setUrl,
      base.setDescription,
      base.setReleaseDate
    ]
  );

  return {
    content,
    isLoading: base.isLoading,
    loadError: base.loadError,
    masterData: base.masterData,
    isSubmitting: base.isSubmitting,
    setIsSubmitting: base.setIsSubmitting,
    error: base.error,
    setError: base.setError,
    formErrors: base.formErrors,
    setFormErrors: base.setFormErrors,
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
    modifiedFields,
    initialValues,
    resetField,
    creatorsModified,
    tagsModified,
    resetCreatorsToInitial,
    resetTagsToInitial,
    ...creatorForm,
    ...tagForm,
    relations: base.relations
  };
}
