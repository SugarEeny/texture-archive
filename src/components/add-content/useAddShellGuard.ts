import { useCallback } from 'react';
import type { CarryoverPayload } from '../../contexts/AddFormCarryoverContext';
import { useAddFormCarryover } from '../../contexts/AddFormCarryoverContext';
import { useAddFormDirty } from '../../hooks/useAddFormDirty';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard';
import { withoutCollectedFiles } from '../../utils/fileSlotContent';
import type { AddContentShellProps } from './AddContentShellTypes';

/**
 * 追加ページの未保存ガード（離脱時の確認 + 別ページへの持ち越し）。
 * dirty の判定には記事の下書き（articlesDirty）も含める
 */
export function useAddShellGuard({
  form,
  files,
  page,
  extraDirty,
  articlesDirty,
  collectCarryoverDrafts
}: Pick<AddContentShellProps, 'form' | 'files' | 'page' | 'extraDirty'> & {
  articlesDirty: boolean;
  collectCarryoverDrafts: () => CarryoverPayload['articleDrafts'];
}) {
  const isDirty = useAddFormDirty({
    form,
    files,
    priceInputs: page.priceInputs,
    thumbnailBlob: files.fileSlots.some((s) => s.thumbnailPreview) ? ({} as Blob) : null,
    extraDirty: extraDirty || articlesDirty
  });
  const { setPending } = useAddFormCarryover();
  const collectCarryover = useCallback((): CarryoverPayload => {
    const payload: CarryoverPayload = {
      title: form.title,
      score: form.score,
      contentTypeId: form.contentTypeId,
      maturityRatingId: form.maturityRatingId,
      platformId: form.platformId,
      releaseDate: form.releaseDate,
      description: form.description,
      creators: form.creators,
      tags: form.tags,
      relations: form.relations?.items,
      // 作品ファイル（束）は持ち越さない（承認済み: 別ページへ移ってももう一度採録を選び直す）
      fileSlots: files.fileSlots.map(withoutCollectedFiles),
      articleDrafts: collectCarryoverDrafts()
    };
    setPending(payload);
    return payload;
  }, [form, files.fileSlots, setPending, collectCarryoverDrafts]);
  const guard = useUnsavedChangesGuard({ isDirty, collectCarryover });
  return { ...guard, isDirty };
}
