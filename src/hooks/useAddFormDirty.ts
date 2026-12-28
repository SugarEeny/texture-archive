import { useMemo } from 'react';
import type { FileSlot } from '../utils/fileUtils';

type FormLike = {
  title: string;
  score: number | null;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  releaseDate: string;
  description: string;
  creators: unknown[];
  tags: unknown[];
  relations?: { items: unknown[] };
};

type FilesLike = {
  fileSlots: FileSlot[];
};

type PriceInputLike = { priceType: string; price?: number | null; currency?: string };

export function useAddFormDirty(args: {
  form: FormLike;
  files: FilesLike;
  priceInputs?: PriceInputLike[];
  thumbnailBlob?: Blob | null;
  extraDirty?: boolean;
}): boolean {
  const { form, files, priceInputs, thumbnailBlob, extraDirty } = args;

  return useMemo(() => {
    if (form.title.trim() !== '') return true;
    if (form.score !== null) return true;
    if (form.contentTypeId !== '') return true;
    if (form.maturityRatingId !== '') return true;
    if (form.platformId !== '') return true;
    if (form.releaseDate !== '') return true;
    if (form.description.trim() !== '') return true;
    if (form.creators.length > 0) return true;
    if (form.tags.length > 0) return true;
    if (form.relations && form.relations.items.length > 0) return true;
    // 手元のファイルか、採録の作品ファイル（C8b）を持つスロットがあれば未保存。fileMetas（リロード後の
    // 情報だけ）は従来どおり数えない（slotHasContent は fileMetas も数えるので使わない）
    if (files.fileSlots.some((s) => s.files.length > 0 || s.collectedFiles !== undefined))
      return true;
    if (files.fileSlots.length > 1) return true;
    if (priceInputs && priceInputs.length > 0) return true;
    if (thumbnailBlob != null) return true;
    if (extraDirty) return true;
    return false;
  }, [
    form.title,
    form.score,
    form.contentTypeId,
    form.maturityRatingId,
    form.platformId,
    form.releaseDate,
    form.description,
    form.creators,
    form.tags,
    form.relations,
    files.fileSlots,
    priceInputs,
    thumbnailBlob,
    extraDirty
  ]);
}
