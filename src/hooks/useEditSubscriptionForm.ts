import { useState, useEffect, useCallback, useMemo } from 'react';
import { useEditFormBase } from './editForm/useEditFormBase';
import { extractCommonInitial } from './editForm/extractCommonInitial';
import { diffCommonFields } from './editForm/diffCommonFields';
import { buildCommonResetMap } from './editForm/buildCommonResetMap';
import { useSelectableEntityField, isEntityFieldModified } from './useSelectableEntityField';
import type { CreatorEntry } from './useCreatorForm';
import type { TagEntry } from './useTagForm';

export type { CreatorEntry, TagEntry };

export type SubscriptionModifiableField =
  | 'title'
  | 'contentTypeId'
  | 'maturityRatingId'
  | 'platformId'
  | 'releaseDate'
  | 'score'
  | 'externalId'
  | 'url'
  | 'description'
  | 'authorName'
  | 'seriesName'
  | 'volNumber';

export function useEditSubscriptionForm(id: number) {
  const base = useEditFormBase(id);
  const { content, creatorForm, tagForm } = base;

  const authorField = useSelectableEntityField();
  const {
    name: authorName,
    id: authorId,
    setName: setAuthorName,
    select: selectAuthor,
    reset: resetAuthorField
  } = authorField;
  const [planName, setPlanName] = useState('');
  const [planId, setPlanId] = useState<number | ''>('');
  const [planTier, setPlanTier] = useState<number | ''>('');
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
    authorName: string;
    authorId: number | null;
    seriesName: string;
    volNumber: string;
    tags: TagEntry[];
    creators: CreatorEntry[];
  } | null>(null);

  useEffect(() => {
    if (!content || !base.isLoaded || base.initialized) return;
    const commonInitial = extractCommonInitial(content, base.masterDataRaw);
    base.initializeCommonFromContent(content, base.masterDataRaw);
    resetAuthorField(content.authorName, content.authorId);
    setPlanName(content.subscriptionPlanName ?? '');
    setSeriesName(content.seriesTitle ?? '');
    const volNumberStr = content.volNumber != null ? String(content.volNumber) : '';
    setVolNumber(volNumberStr);
    setInitialValues({
      ...commonInitial,
      authorName: content.authorName,
      authorId: content.authorId,
      seriesName: content.seriesTitle ?? '',
      volNumber: volNumberStr
    });
    base.setInitialized(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, base.isLoaded, base.initialized]);

  const modifiedFields = useMemo<Set<SubscriptionModifiableField>>(() => {
    if (!initialValues) return new Set();
    const fields = new Set<SubscriptionModifiableField>([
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
    if (isEntityFieldModified(authorField, initialValues.authorName, initialValues.authorId))
      fields.add('authorName');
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
    authorField,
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
        authorName: () => resetAuthorField(initialValues.authorName, initialValues.authorId),
        seriesName: () => setSeriesName(initialValues.seriesName),
        volNumber: () => setVolNumber(initialValues.volNumber)
      };
      m[field]?.();
    },
    [
      initialValues,
      resetAuthorField,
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
