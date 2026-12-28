import { useState, useCallback } from 'react';
import type { MasterData } from '../../services/api';
import { useMasterData } from '../../contexts/useMasterData';
import { useContentDetail } from '../useContentDetail';
import { useCreatorForm } from '../useCreatorForm';
import { useTagForm } from '../useTagForm';
import { useRelationDrafts } from '../relations/useRelationDrafts';
import { extractCommonInitial } from './extractCommonInitial';
import type { ContentDetail } from '../../types/ui';

interface MasterDataForInit {
  platforms: { id: string | number; name: string }[];
}

export function useEditFormBase(id: number) {
  const { content, isLoading, error: loadError } = useContentDetail(id);
  const { isLoaded, refresh: _refresh, ...masterDataRaw } = useMasterData();
  const masterData: MasterData | null = isLoaded ? masterDataRaw : null;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const [title, setTitle] = useState('');
  const [score, setScore] = useState<number | null>(null);
  const [contentTypeId, setContentTypeId] = useState('');
  const [maturityRatingId, setMaturityRatingId] = useState('');
  const [platformId, setPlatformId] = useState<number | ''>('');
  const [externalId, setExternalId] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [releaseDate, setReleaseDate] = useState('');

  const creatorForm = useCreatorForm(masterData);
  const tagForm = useTagForm(setError);
  const relations = useRelationDrafts();
  const { init: initRelations } = relations;
  const [initialized, setInitialized] = useState(false);

  const initializeCommonFromContent = useCallback(
    (c: ContentDetail, rawData: MasterDataForInit) => {
      const {
        title: t,
        score: s,
        contentTypeId: ct,
        maturityRatingId: mr,
        platformId: pid,
        externalId: eid,
        url: u,
        description: desc,
        releaseDate: rd,
        creators,
        tags
      } = extractCommonInitial(c, rawData);
      setTitle(t);
      setScore(s);
      setContentTypeId(ct);
      setMaturityRatingId(mr);
      setPlatformId(pid);
      setExternalId(eid);
      setUrl(u);
      setDescription(desc);
      setReleaseDate(rd);
      creatorForm.setCreators(creators);
      // 「続き」のカードに出している手動の 1 件も含め、手で結んだものは全部ここで直す
      initRelations(c.relations ?? []);
      tags.forEach((tag) =>
        tagForm.handleTagSuggestionClick({
          id: tag.id ?? 0,
          name: tag.name,
          primaryParentTitle: tag.primaryParentTitle ?? null,
          categoryId: null,
          usageCount: 0,
          parentIds: [],
          // 既存作品から復元する付与済みタグ。別名は付与情報に含まれず、
          // ここでの用途（選択済みチップ化）にも要らないので空で通す
          aliases: []
        })
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [creatorForm.setCreators, tagForm.handleTagSuggestionClick, initRelations]
  );

  return {
    content,
    isLoading,
    loadError,
    masterData,
    masterDataRaw,
    isLoaded,
    isSubmitting,
    setIsSubmitting,
    error,
    setError,
    formErrors,
    setFormErrors,
    title,
    setTitle,
    score,
    setScore,
    contentTypeId,
    setContentTypeId,
    maturityRatingId,
    setMaturityRatingId,
    platformId,
    setPlatformId,
    externalId,
    setExternalId,
    url,
    setUrl,
    description,
    setDescription,
    releaseDate,
    setReleaseDate,
    creatorForm,
    tagForm,
    relations,
    initialized,
    setInitialized,
    initializeCommonFromContent
  };
}
