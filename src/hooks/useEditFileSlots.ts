import { useState, useMemo, useRef, useEffect } from 'react';
import type { FileSlot } from '../utils/fileUtils';
import type { ContentSlotInput, UseEditFileSlotsOptions } from './useEditFileSlots/types';
import { useExistingSlotsState } from './useEditFileSlots/useExistingSlotsState';
import { useNewVariantSlotsState } from './useEditFileSlots/useNewVariantSlotsState';
import { computeVariantDiffs } from './useEditFileSlots/computeVariantDiffs';
import { computeCompatibleContentTypes } from '../utils/contentTypeCompat';
import { excludeUploadLockedTypes } from '../utils/contentTypeGroups';

export type { ExistingEditSlot, NewEditVariantSlot } from './useEditFileSlots/types';

export function useEditFileSlots(content: ContentSlotInput, options?: UseEditFileSlotsOptions) {
  const existing = useExistingSlotsState(content, options);
  const newVariants = useNewVariantSlotsState(options);

  const {
    initialSlots,
    existingSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    deletedEntriesPerSlot,
    deletedVariantIds,
    hasDeletedExistingFiles
  } = existing;
  const { newVariantSlots } = newVariants;

  const [selectedSlotId, setSelectedSlotId] = useState<string>(() => initialSlots[0]?.id ?? 'main');

  // 新規バリアント追加時に自動選択
  const prevNewCountRef = useRef(newVariantSlots.length);
  useEffect(() => {
    if (newVariantSlots.length > prevNewCountRef.current && newVariantSlots.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 新規バリアント追加時の自動選択
      setSelectedSlotId(newVariantSlots[newVariantSlots.length - 1].id);
    }
    prevNewCountRef.current = newVariantSlots.length;
  }, [newVariantSlots.length, newVariantSlots]);

  // 選択中バリアントの初期値を FileSlot 形式で返す（既存バリアント以外は null）
  const initialVariantFileSlot = useMemo<FileSlot | null>(() => {
    const ev = initialSlots.find((s) => s.id === selectedSlotId && s.kind === 'existing-variant');
    if (!ev) return null;
    return {
      id: ev.id,
      type: 'variant',
      files: [],
      label: ev.label ?? '',
      contentTypeId: ev.contentTypeId ?? '',
      maturityRatingId: ev.maturityRatingId ?? '',
      score: ev.score ?? null,
      creators: ev.creators ?? [],
      tags: ev.tags ?? [],
      thumbnailPreview: ev.thumbnailPreview
    };
  }, [selectedSlotId, initialSlots]);

  // 選択中バリアントを FileSlot 形式で返す（null = 本体フォームを表示）
  const selectedVariantFileSlot = useMemo<FileSlot | null>(() => {
    const ev = existingSlots.find(
      (s) => s.id === selectedSlotId && s.kind === 'existing-variant' && !s.markedForDeletion
    );
    if (ev) {
      return {
        id: ev.id,
        type: 'variant',
        files: [],
        label: ev.label ?? '',
        contentTypeId: ev.contentTypeId ?? '',
        maturityRatingId: ev.maturityRatingId ?? '',
        score: ev.score ?? null,
        creators: ev.creators ?? [],
        tags: ev.tags ?? [],
        thumbnailPreview: ev.thumbnailPreview,
        thumbnailFile: ev.thumbnailFile
      };
    }
    const nv = newVariantSlots.find((s) => s.id === selectedSlotId);
    if (nv) {
      return {
        id: nv.id,
        type: 'variant',
        files: nv.files,
        label: nv.label,
        contentTypeId: nv.contentTypeId,
        maturityRatingId: nv.maturityRatingId,
        score: nv.score,
        creators: nv.creators,
        tags: nv.tags,
        thumbnailPreview: nv.thumbnailPreview,
        thumbnailFile: nv.thumbnailFile,
        thumbnailEntryName: nv.thumbnailEntryName
      };
    }
    return null;
  }, [selectedSlotId, existingSlots, newVariantSlots]);

  // 選択中の既存バリアントの有効ファイル（DB 既存 - 削除済み + 追加分）から互換作品形式を算出。
  // 新規バリアントとメインは undefined（VariantBasicFields が slot.files から自身で算出するため）。
  const optionsMasterData = options?.masterData;
  const selectedVariantCompatibleContentTypes = useMemo<
    { id: string; name: string }[] | undefined
  >(() => {
    if (!optionsMasterData) return undefined;
    if (newVariantSlots.some((s) => s.id === selectedSlotId)) return undefined;
    const ev = existingSlots.find(
      (s) => s.id === selectedSlotId && s.kind === 'existing-variant' && !s.markedForDeletion
    );
    if (!ev) return undefined;
    const deleted = deletedExistingFilesPerSlot[selectedSlotId] ?? new Set<number>();
    const validExistingNames = ev.files
      .filter((f) => !deleted.has(f.fileIndex))
      .map((f) => f.fileName ?? '');
    const pendingNames = (newFilesPerSlot[selectedSlotId] ?? []).map((f) => f.name);
    const byExtension = computeCompatibleContentTypes(
      [...validExistingNames, ...pendingNames],
      optionsMasterData
    );
    // 拡張子は「何としてアップロードできるか」しか答えない（manga は cbz も個別画像も受ける）。
    // 既存バリアントは finalize 済みで保存レイアウトが確定しているため image を候補から外す
    return excludeUploadLockedTypes(byExtension, ev.contentTypeId ?? '');
  }, [
    selectedSlotId,
    existingSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    newVariantSlots,
    optionsMasterData
  ]);

  // enqueueUpload に渡す FileSlot 配列
  const allNewFileSlots = useMemo<FileSlot[]>(() => {
    const mainSlot = existingSlots[0];
    const mainFiles = newFilesPerSlot['main'] ?? [];
    const main: FileSlot = {
      id: 'main',
      type: 'main',
      files: mainFiles,
      label: mainSlot?.label ?? 'main',
      contentTypeId: ''
    };

    // 既存バリアントで「ファイル追加 or エントリ削除 or ファイル削除」があるもの
    const changedExistingVariants: FileSlot[] = existingSlots
      .filter((s) => {
        if (s.kind !== 'existing-variant' || s.contentId == null || s.markedForDeletion)
          return false;
        const hasNewFiles = (newFilesPerSlot[s.id]?.length ?? 0) > 0;
        const hasDeletedFiles = (deletedExistingFilesPerSlot[s.id]?.size ?? 0) > 0;
        const hasDeletedEntries = [...(deletedEntriesPerSlot[s.id]?.values() ?? [])].some(
          (set) => set.size > 0
        );
        return hasNewFiles || hasDeletedFiles || hasDeletedEntries;
      })
      .map((s) => ({
        id: s.id,
        type: 'variant' as const,
        files: newFilesPerSlot[s.id] ?? [],
        label: s.label || 'variant',
        contentTypeId: s.contentTypeId ?? '',
        maturityRatingId: s.maturityRatingId,
        existingContentId: s.contentId!
      }));

    const newVariants: FileSlot[] = newVariantSlots.map((s) => ({
      id: s.id,
      type: 'variant',
      files: s.files,
      label: s.label || 'variant',
      contentTypeId: s.contentTypeId,
      maturityRatingId: s.maturityRatingId,
      creators: s.creators,
      tags: s.tags,
      thumbnailFile: s.thumbnailFile
    }));
    return [main, ...changedExistingVariants, ...newVariants];
  }, [
    existingSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    deletedEntriesPerSlot,
    newVariantSlots
  ]);

  const hasFileChanges = useMemo(
    () =>
      hasDeletedExistingFiles ||
      deletedVariantIds.length > 0 ||
      Object.values(newFilesPerSlot).some((files) => files.length > 0) ||
      newVariantSlots.some((s) => s.files.length > 0),
    [hasDeletedExistingFiles, deletedVariantIds, newFilesPerSlot, newVariantSlots]
  );

  const hasSlotLabelChanges = useMemo(
    () => existingSlots.some((s, i) => s.label !== (initialSlots[i]?.label ?? null)),
    [existingSlots, initialSlots]
  );

  const hasVariantMetaChanges = useMemo(
    () =>
      existingSlots.some((s, i) => {
        if (s.kind !== 'existing-variant') return false;
        const init = initialSlots[i];
        if (!init || init.kind !== 'existing-variant') return false;
        if (s.contentTypeId !== init.contentTypeId) return true;
        if (s.maturityRatingId !== init.maturityRatingId) return true;
        if ((s.score ?? null) !== (init.score ?? null)) return true;
        if (s.thumbnailFile !== undefined) return true;
        if (s.thumbnailPageRef != null) return true;
        if (s.thumbnailFrameRef != null) return true;
        const cKey = (c: { name: string; roleId: string }) => `${c.name}:${c.roleId}`;
        if (
          JSON.stringify((s.creators ?? []).map(cKey).sort()) !==
          JSON.stringify((init.creators ?? []).map(cKey).sort())
        )
          return true;
        return (
          JSON.stringify((s.tags ?? []).map((t) => t.name).sort()) !==
          JSON.stringify((init.tags ?? []).map((t) => t.name).sort())
        );
      }),
    [existingSlots, initialSlots]
  );

  // 確認モーダルの「ファイルを再構築します」用。バリアントの削除や新しいバリアントの
  // ファイルではページ番号が変わらないので、既存スロットのファイルが変わる時だけ立てる
  const hasRebuildChanges = useMemo(
    () =>
      hasDeletedExistingFiles || Object.values(newFilesPerSlot).some((files) => files.length > 0),
    [hasDeletedExistingFiles, newFilesPerSlot]
  );

  const hasSlotChanges = hasFileChanges;

  const variantThumbnailChanges = useMemo(
    () =>
      existingSlots
        .filter(
          (s): s is typeof s & { contentId: number } =>
            s.kind === 'existing-variant' &&
            s.contentId != null &&
            (s.thumbnailFile !== undefined ||
              s.thumbnailPageRef != null ||
              s.thumbnailFrameRef != null)
        )
        .map((s) => ({
          variantId: s.contentId,
          thumbnailFile: s.thumbnailFile ?? null,
          page: s.thumbnailPageRef,
          frame: s.thumbnailFrameRef
        })),
    [existingSlots]
  );

  const variantDiffs = useMemo(
    () =>
      computeVariantDiffs({
        initialSlots: existing.initialSlots,
        existingSlots,
        newFilesPerSlot,
        newVariantSlots
      }),
    [existing.initialSlots, existingSlots, newFilesPerSlot, newVariantSlots]
  );

  return {
    // 既存スロット系
    existingSlots: existing.existingSlots,
    /** スロットに出さない記事の子の数（新規バリアントの自動番号がこの分を飛ばさない） */
    hiddenVariantCount: existing.hiddenVariantCount,
    updateExistingSlotLabel: existing.updateExistingSlotLabel,
    updateExistingVariantSlot: existing.updateExistingVariantSlot,
    markForDeletion: existing.markForDeletion,
    restoreVariant: existing.restoreVariant,
    addFilesToExistingSlot: existing.addFilesToExistingSlot,
    removeNewFileFromExistingSlot: existing.removeNewFileFromExistingSlot,
    resetExistingSlotChanges: existing.resetExistingSlotChanges,
    resetExistingSlotLabel: existing.resetExistingSlotLabel,
    isSlotLabelModified: existing.isSlotLabelModified,
    newFilesPerSlot: existing.newFilesPerSlot,
    deletedExistingFilesPerSlot: existing.deletedExistingFilesPerSlot,
    deletedEntriesPerSlot: existing.deletedEntriesPerSlot,
    deleteExistingFile: existing.deleteExistingFile,
    restoreExistingFile: existing.restoreExistingFile,
    deleteExistingEntry: existing.deleteExistingEntry,
    restoreExistingEntry: existing.restoreExistingEntry,
    hasDeletedExistingFiles: existing.hasDeletedExistingFiles,
    deletedVariantIds: existing.deletedVariantIds,
    hasNewFilesForSlot: existing.hasNewFilesForSlot,
    // 新規バリアント系
    newVariantSlots: newVariants.newVariantSlots,
    addNewVariantSlot: newVariants.addNewVariantSlot,
    removeNewVariantSlot: newVariants.removeNewVariantSlot,
    addFilesToNewVariant: newVariants.addFilesToNewVariant,
    removeFileFromNewVariant: newVariants.removeFileFromNewVariant,
    updateNewVariantLabel: newVariants.updateNewVariantLabel,
    updateNewVariantSlot: newVariants.updateNewVariantSlot,
    setNewVariantThumbnail: newVariants.setNewVariantThumbnail,
    clearNewVariantThumbnail: newVariants.clearNewVariantThumbnail,
    resetNewVariantThumbnail: newVariants.resetNewVariantThumbnail,
    // 合成系
    allNewFileSlots,
    hasFileChanges,
    hasRebuildChanges,
    hasSlotLabelChanges,
    hasVariantMetaChanges,
    hasSlotChanges,
    variantDiffs,
    selectedSlotId,
    setSelectedSlotId,
    selectedVariantFileSlot,
    selectedVariantCompatibleContentTypes,
    initialVariantFileSlot,
    setVariantThumbnail: existing.setVariantThumbnail,
    setVariantThumbnailFromPage: existing.setVariantThumbnailFromPage,
    setVariantThumbnailFromFrame: existing.setVariantThumbnailFromFrame,
    clearVariantThumbnail: existing.clearVariantThumbnail,
    resetVariantThumbnail: existing.resetVariantThumbnail,
    variantThumbnailChanges
  };
}
