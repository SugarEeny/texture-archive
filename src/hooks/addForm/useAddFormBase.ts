import { useState, useEffect, useCallback } from 'react';
import type { MasterData } from '../../services/api';
import { useMasterData } from '../../contexts/useMasterData';
import { useCreatorForm } from '../useCreatorForm';
import { useTagForm } from '../useTagForm';
import { useRelationDrafts } from '../relations/useRelationDrafts';
import { NON_IMAGE_ZIP_GUIDE } from '../../utils/nonImageZipGuide';

/**
 * Add 系フォームフック (Purchase/Subscription/SocialMedia) で共通する
 * base state 群を管理する。
 *
 * 含まれる state:
 * - masterData + 初期 fetch
 * - isSubmitting
 * - error (5秒自動非表示)
 * - 共通 form fields (title/score/contentTypeId/maturityRatingId/platformId/externalId/url/releaseDate)
 * - validation state (formErrors/variantErrors)
 * - creator form + tag form
 */
export function useAddFormBase() {
  const { isLoaded, refresh: refreshMasterData, ...masterDataRaw } = useMasterData();
  const masterData: MasterData | null = isLoaded ? masterDataRaw : null;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 共通 form fields
  const [title, setTitle] = useState('');
  const [score, setScore] = useState<number | null>(null);
  const [contentTypeId, setContentTypeId] = useState('');
  const [maturityRatingId, setMaturityRatingId] = useState('');
  const [platformId, setPlatformId] = useState<number | ''>('');
  const [externalId, setExternalId] = useState('');
  const [url, setUrl] = useState('');
  // 紹介文（Markdown）。'' が空
  const [description, setDescription] = useState('');
  const [releaseDate, setReleaseDate] = useState('');

  // 採録の記事本文を取り込んだときだけ true。本体スロットのファイル必須を外す（記事だけの投稿用）
  const [allowEmptyMain, setAllowEmptyMain] = useState(false);

  // validation state
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [variantErrors, setVariantErrors] = useState<Set<string>>(new Set());

  const creatorForm = useCreatorForm(masterData);
  const tagForm = useTagForm(setError);
  // 関連付けは本体側に 1 つ。作成の本文にまとめて載せる
  const relations = useRelationDrafts();
  const { reset: resetRelations } = relations;

  // Auto-hide error after 5 seconds
  useEffect(() => {
    // 操作つきの案内は、押す前に消えないよう自動では隠さない
    if (error && error !== NON_IMAGE_ZIP_GUIDE) {
      const timer = setTimeout(() => setError(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const clearVariantError = useCallback((slotId: string) => {
    setVariantErrors((prev) => {
      const next = new Set(prev);
      next.delete(slotId);
      return next;
    });
  }, []);

  const resetCommonFields = useCallback(() => {
    setTitle('');
    setScore(null);
    setContentTypeId('');
    setMaturityRatingId('');
    setPlatformId('');
    setExternalId('');
    setUrl('');
    setDescription('');
    setReleaseDate('');
    setAllowEmptyMain(false);
    setFormErrors({});
    setVariantErrors(new Set());
    setError(null);
    creatorForm.resetCreators();
    tagForm.resetTags();
    resetRelations();
  }, [creatorForm, tagForm, resetRelations]);

  return {
    masterData,
    refreshMasterData,
    isSubmitting,
    setIsSubmitting,
    error,
    setError,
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
    formErrors,
    setFormErrors,
    variantErrors,
    setVariantErrors,
    clearVariantError,
    allowEmptyMain,
    setAllowEmptyMain,
    resetCommonFields,
    creatorForm,
    tagForm,
    relations
  };
}
