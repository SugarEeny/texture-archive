import { useState, useCallback, useMemo, useRef } from 'react';
import type { ExistingEditSlot, ContentSlotInput, UseEditFileSlotsOptions } from './types';
import { validateFileDrop } from '../useFileSlots/validateFileDrop';
import {
  buildInitialExistingSlots,
  countHiddenArticleChildren,
  patchSlot,
  thumbnailPatchFromFile,
  thumbnailPatchFromPage,
  thumbnailPatchFromFrame,
  clearedThumbnailPatch,
  resetThumbnailPatch,
  prepareExistingSlotDrop
} from './existingSlotHelpers';

export function useExistingSlotsState(
  content: ContentSlotInput,
  options?: UseEditFileSlotsOptions
) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialSlots = useMemo<ExistingEditSlot[]>(() => buildInitialExistingSlots(content), []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hiddenVariantCount = useMemo(() => countHiddenArticleChildren(content), []);

  const [existingSlots, setExistingSlots] = useState<ExistingEditSlot[]>(initialSlots);
  const [newFilesPerSlot, setNewFilesPerSlot] = useState<Record<string, File[]>>({});
  const [deletedExistingFilesPerSlot, setDeletedExistingFilesPerSlot] = useState<
    Record<string, Set<number>>
  >({});
  // key: slotId, value: Map<fileIndex, Set<entryName>>
  const [deletedEntriesPerSlot, setDeletedEntriesPerSlot] = useState<
    Record<string, Map<number, Set<string>>>
  >({});

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const existingSlotsRef = useRef(existingSlots);
  existingSlotsRef.current = existingSlots;
  const newFilesPerSlotRef = useRef(newFilesPerSlot);
  newFilesPerSlotRef.current = newFilesPerSlot;
  const deletedExistingFilesPerSlotRef = useRef(deletedExistingFilesPerSlot);
  deletedExistingFilesPerSlotRef.current = deletedExistingFilesPerSlot;

  // ── ラベル更新 ────────────────────────────────────────────────────
  const updateExistingSlotLabel = useCallback((slotId: string, label: string) => {
    setExistingSlots((prev) => patchSlot(prev, slotId, { label }));
  }, []);

  // ── バリアントメタデータ更新 ──────────────────────────────────────
  const updateExistingVariantSlot = useCallback(
    (
      slotId: string,
      changes: Partial<
        Pick<ExistingEditSlot, 'contentTypeId' | 'maturityRatingId' | 'score' | 'creators' | 'tags'>
      >
    ) => {
      setExistingSlots((prev) => patchSlot(prev, slotId, changes));
    },
    []
  );

  // ── ファイル削除マーク ────────────────────────────────────────────
  const deleteExistingFile = useCallback((slotId: string, fileIndex: number) => {
    setDeletedExistingFilesPerSlot((prev) => {
      const next = new Set(prev[slotId] ?? []);
      next.add(fileIndex);
      return { ...prev, [slotId]: next };
    });
  }, []);

  const restoreExistingFile = useCallback((slotId: string, fileIndex: number) => {
    setDeletedExistingFilesPerSlot((prev) => {
      const next = new Set(prev[slotId] ?? []);
      next.delete(fileIndex);
      return { ...prev, [slotId]: next };
    });
  }, []);

  // ── エントリ単位の削除マーク ──────────────────────────────────────
  const deleteExistingEntry = useCallback(
    (slotId: string, fileIndex: number, entryName: string) => {
      setDeletedEntriesPerSlot((prev) => {
        const slotMap = new Map(prev[slotId] ?? []);
        const names = new Set(slotMap.get(fileIndex) ?? []);
        names.add(entryName);
        slotMap.set(fileIndex, names);
        return { ...prev, [slotId]: slotMap };
      });
    },
    []
  );

  const restoreExistingEntry = useCallback(
    (slotId: string, fileIndex: number, entryName: string) => {
      setDeletedEntriesPerSlot((prev) => {
        const slotMap = new Map(prev[slotId] ?? []);
        const names = new Set(slotMap.get(fileIndex) ?? []);
        names.delete(entryName);
        slotMap.set(fileIndex, names);
        return { ...prev, [slotId]: slotMap };
      });
    },
    []
  );

  // ── バリアント削除マーク ──────────────────────────────────────────
  const markForDeletion = useCallback((contentId: number) => {
    setExistingSlots((prev) =>
      prev.map((s) =>
        s.kind === 'existing-variant' && s.contentId === contentId
          ? { ...s, markedForDeletion: true }
          : s
      )
    );
  }, []);

  const restoreVariant = useCallback((contentId: number) => {
    setExistingSlots((prev) =>
      prev.map((s) =>
        s.kind === 'existing-variant' && s.contentId === contentId
          ? { ...s, markedForDeletion: false }
          : s
      )
    );
  }, []);

  // ── 新規ファイル追加 ──────────────────────────────────────────────
  const addFilesToExistingSlot = useCallback((slotId: string, files: File[]) => {
    const opts = optionsRef.current;
    const slot = existingSlotsRef.current.find((s) => s.id === slotId);

    const { syntheticSlot, resolvedTypeId } = prepareExistingSlotDrop({
      slot,
      deleted: deletedExistingFilesPerSlotRef.current[slotId] ?? new Set<number>(),
      pending: newFilesPerSlotRef.current[slotId] ?? [],
      pageContentTypeId: opts?.contentTypeId ?? ''
    });

    const result = validateFileDrop(syntheticSlot, files, resolvedTypeId, opts?.masterData ?? null);
    if (!result.ok) {
      opts?.setError?.(result.error);
      return;
    }
    opts?.setError?.(null);
    setNewFilesPerSlot((prev) => ({
      ...prev,
      [slotId]: [...(prev[slotId] ?? []), ...result.files]
    }));
  }, []);

  const removeNewFileFromExistingSlot = useCallback((slotId: string, fileIndex: number) => {
    setNewFilesPerSlot((prev) => ({
      ...prev,
      [slotId]: (prev[slotId] ?? []).filter((_, i) => i !== fileIndex)
    }));
  }, []);

  // ── バリアントサムネイル操作 ──────────────────────────────────────
  const setVariantThumbnail = useCallback(
    (slotId: string, file: File, preview: string, entryName?: string) => {
      setExistingSlots((prev) =>
        patchSlot(prev, slotId, thumbnailPatchFromFile(file, preview, entryName))
      );
    },
    []
  );

  const setVariantThumbnailFromPage = useCallback(
    (slotId: string, page: number, preview: string, entryName?: string) => {
      setExistingSlots((prev) =>
        patchSlot(prev, slotId, thumbnailPatchFromPage(page, preview, entryName))
      );
    },
    []
  );

  const setVariantThumbnailFromFrame = useCallback(
    (slotId: string, fileIndex: number, ms: number, preview: string) => {
      setExistingSlots((prev) =>
        patchSlot(prev, slotId, thumbnailPatchFromFrame(fileIndex, ms, preview))
      );
    },
    []
  );

  const clearVariantThumbnail = useCallback((slotId: string) => {
    setExistingSlots((prev) => patchSlot(prev, slotId, clearedThumbnailPatch()));
  }, []);

  const resetVariantThumbnail = useCallback(
    (slotId: string) => {
      const original = initialSlots.find((s) => s.id === slotId)?.thumbnailPreview;
      setExistingSlots((prev) => patchSlot(prev, slotId, resetThumbnailPatch(original)));
    },
    [initialSlots]
  );

  // ── リセット ──────────────────────────────────────────────────────
  const resetExistingSlotChanges = useCallback((slotId: string) => {
    setExistingSlots((prev) => patchSlot(prev, slotId, { markedForDeletion: false }));
    setNewFilesPerSlot((prev) => ({ ...prev, [slotId]: [] }));
    setDeletedExistingFilesPerSlot((prev) => ({ ...prev, [slotId]: new Set() }));
    setDeletedEntriesPerSlot((prev) => ({ ...prev, [slotId]: new Map() }));
  }, []);

  const resetExistingSlotLabel = useCallback(
    (slotId: string) => {
      const idx = existingSlots.findIndex((s) => s.id === slotId);
      const originalLabel = idx >= 0 ? (initialSlots[idx]?.label ?? null) : null;
      setExistingSlots((prev) => patchSlot(prev, slotId, { label: originalLabel }));
    },
    [existingSlots, initialSlots]
  );

  const isSlotLabelModified = useCallback(
    (slotId: string) => {
      const idx = existingSlots.findIndex((s) => s.id === slotId);
      if (idx === -1) return false;
      return existingSlots[idx].label !== (initialSlots[idx]?.label ?? null);
    },
    [existingSlots, initialSlots]
  );

  // ── 派生値 ────────────────────────────────────────────────────────
  const hasDeletedExistingFiles = useMemo(
    () =>
      Object.values(deletedExistingFilesPerSlot).some((s) => s.size > 0) ||
      Object.values(deletedEntriesPerSlot).some((m) => [...m.values()].some((s) => s.size > 0)),
    [deletedExistingFilesPerSlot, deletedEntriesPerSlot]
  );

  const deletedVariantIds = useMemo(
    () => existingSlots.filter((s) => s.markedForDeletion).map((s) => s.contentId!),
    [existingSlots]
  );

  const hasNewFilesForSlot = useCallback(
    (slotId: string) => (newFilesPerSlot[slotId]?.length ?? 0) > 0,
    [newFilesPerSlot]
  );

  return {
    initialSlots,
    hiddenVariantCount,
    existingSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    deletedEntriesPerSlot,
    updateExistingSlotLabel,
    updateExistingVariantSlot,
    deleteExistingFile,
    restoreExistingFile,
    deleteExistingEntry,
    restoreExistingEntry,
    markForDeletion,
    restoreVariant,
    addFilesToExistingSlot,
    removeNewFileFromExistingSlot,
    resetExistingSlotChanges,
    resetExistingSlotLabel,
    isSlotLabelModified,
    hasDeletedExistingFiles,
    deletedVariantIds,
    hasNewFilesForSlot,
    setVariantThumbnail,
    setVariantThumbnailFromPage,
    setVariantThumbnailFromFrame,
    clearVariantThumbnail,
    resetVariantThumbnail
  };
}
