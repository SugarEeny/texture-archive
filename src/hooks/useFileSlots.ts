import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { MasterData } from '../services/api';
import { FileSlot, isReadableArchive } from '../utils/fileUtils';
import { usePreviewUrls } from './usePreviewUrls';
import { useZipContents } from './useZipContents';
import { validateFileDrop } from './useFileSlots/validateFileDrop';
import { inspectArchiveFiles } from './useFileSlots/inspectArchiveFiles';
import { useSlotResize } from './useFileSlots/useSlotResize';
import { useRejectedDrop } from './useFileSlots/useRejectedDrop';

export { validateFileDrop } from './useFileSlots/validateFileDrop';

interface UseFileSlotsParams {
  contentTypeId: string;
  masterData: MasterData | null;
  setError: (error: string | null) => void;
  onSlotEmpty?: (slotId: string) => void;
}

export function useFileSlots({
  contentTypeId,
  masterData,
  setError,
  onSlotEmpty
}: UseFileSlotsParams) {
  const [fileSlots, setFileSlots] = useState<FileSlot[]>([
    { id: 'main', type: 'main', files: [], label: '', contentTypeId: '' }
  ]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('main');
  const [dragOverSlotId, setDragOverSlotId] = useState<string | null>(null);
  const [variantDropZoneDragOver, setVariantDropZoneDragOver] = useState(false);
  const [zipContentMap, setZipContentMap] = useState<Map<File, boolean>>(new Map());
  const { rejectedDrop, rejectNonImageDrop, clearRejectedDrop } = useRejectedDrop();

  const mainSlotZipHasNonImages = useMemo((): boolean | null => {
    const mainSlot = fileSlots.find((s) => s.id === 'main');
    if (!mainSlot) return null;
    const readableZips = mainSlot.files.filter((f) => isReadableArchive(f.name));
    if (readableZips.length === 0) return null;
    return readableZips.some((f) => zipContentMap.get(f) === true);
  }, [fileSlots, zipContentMap]);

  const { previewUrls, resetPreviewUrls } = usePreviewUrls(fileSlots);
  const { zipContents, collapsedZips, setCollapsedZips, resetZipContents } =
    useZipContents(fileSlots);
  const { slotListHeights, startResize } = useSlotResize();

  // Scroll selected slot into view
  useEffect(() => {
    if (!selectedSlotId) return;
    document
      .getElementById(`slot-${selectedSlotId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedSlotId]);

  // ページ内でのドラッグ中、ブラウザのデフォルト動作（ファイルダウンロード/ナビゲーション）を防止
  useEffect(() => {
    const preventDefault = (e: DragEvent) => e.preventDefault();
    document.addEventListener('dragover', preventDefault);
    document.addEventListener('drop', preventDefault);
    return () => {
      document.removeEventListener('dragover', preventDefault);
      document.removeEventListener('drop', preventDefault);
    };
  }, []);

  // --- Slot management ---
  const updateSlot = useCallback((slotId: string, updates: Partial<FileSlot>) => {
    setFileSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, ...updates } : s)));
  }, []);

  const addVariantSlot = useCallback(() => {
    const newId = `variant_${Date.now()}`;
    setFileSlots((prev) => [
      ...prev,
      { id: newId, type: 'variant', files: [], label: '', contentTypeId: '' }
    ]);
    setSelectedSlotId(newId);
  }, []);

  const removeSlot = useCallback((slotId: string) => {
    setFileSlots((prev) => prev.filter((s) => s.id !== slotId));
    setSelectedSlotId((prev) => (prev === slotId ? 'main' : prev));
  }, []);

  // --- File handlers ---
  const handleFileDrop = useCallback(
    async (slotId: string, droppedFiles: FileList | File[], contentTypeOverride?: string) => {
      setError(null);
      const filesArray = Array.from(droppedFiles);
      if (filesArray.length === 0) return;
      const slot = fileSlots.find((s) => s.id === slotId);
      if (!slot) return;

      const effectiveContentTypeId =
        slot.type === 'variant' ? slot.contentTypeId || '' : (contentTypeOverride ?? contentTypeId);
      const result = validateFileDrop(slot, filesArray, effectiveContentTypeId, masterData);

      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.warning) setError(result.warning);

      // 非アーカイブのみの場合は同期的に更新（テストの同期 act() 互換のため await を避ける）
      const hasReadableArchives = result.files.some((f) => isReadableArchive(f.name));
      if (hasReadableArchives) {
        const { archiveStates, mangaCgNonImageError } = await inspectArchiveFiles(
          result.files,
          effectiveContentTypeId
        );
        if (archiveStates.size > 0) {
          setZipContentMap((prev) => {
            const next = new Map(prev);
            archiveStates.forEach((v, k) => next.set(k, v));
            return next;
          });
        }
        if (mangaCgNonImageError) {
          rejectNonImageDrop(slot.type, slotId, result.files, setError);
          return;
        }
      }

      // 手元ファイルと採録の作品ファイル（束）は 1 スロットに混ぜない
      updateSlot(slotId, { files: [...slot.files, ...result.files], collectedFiles: undefined });
    },
    [fileSlots, updateSlot, contentTypeId, masterData, setError, rejectNonImageDrop]
  );

  const removeFile = useCallback(
    (slotId: string, fileIndex: number) => {
      const slot = fileSlots.find((s) => s.id === slotId);
      if (!slot) return;
      const removedFile = slot.files[fileIndex];
      const newFiles = slot.files.filter((_, i) => i !== fileIndex);
      const updates: Partial<FileSlot> = { files: newFiles };
      // 削除されたファイルがサムネイルなら一緒にクリア
      if (removedFile && slot.thumbnailFile === removedFile) {
        updates.thumbnailFile = null;
        updates.thumbnailPreview = '';
        updates.thumbnailEntryName = undefined;
        updates.isThumbnailManual = false;
      }
      if (newFiles.length === 0) {
        // 動画キャプチャ/アーカイブ抽出由来のサムネは元ファイルと別 File のため
        // 上の比較では消えない。ファイル 0 件のスロットにサムネを残さない
        updates.thumbnailFile = null;
        updates.thumbnailPreview = '';
        updates.thumbnailEntryName = undefined;
        updates.isThumbnailManual = false;
        updates.label = '';
        updates.contentTypeId = '';
        updates.maturityRatingId = undefined;
        updates.creators = undefined;
        updates.tags = undefined;
        onSlotEmpty?.(slotId);
      }
      if (removedFile && isReadableArchive(removedFile.name)) {
        setZipContentMap((prev) => {
          const m = new Map(prev);
          m.delete(removedFile);
          return m;
        });
      }
      updateSlot(slotId, updates);
    },
    [fileSlots, updateSlot, onSlotEmpty]
  );

  const clearSlotFiles = useCallback(
    (slotId: string) => {
      const slot = fileSlots.find((s) => s.id === slotId);
      if (slot) {
        const zips = slot.files.filter((f) => isReadableArchive(f.name));
        if (zips.length > 0) {
          setZipContentMap((prev) => {
            const m = new Map(prev);
            zips.forEach((f) => m.delete(f));
            return m;
          });
        }
      }
      updateSlot(slotId, {
        files: [],
        label: '',
        contentTypeId: '',
        maturityRatingId: undefined,
        creators: undefined,
        tags: undefined,
        thumbnailFile: null,
        thumbnailPreview: '',
        thumbnailEntryName: undefined,
        isThumbnailManual: false,
        collectedFiles: undefined
      });
      onSlotEmpty?.(slotId);
    },
    [fileSlots, updateSlot, onSlotEmpty]
  );

  // --- Drag & Drop handlers ---
  const handleDragOver = useCallback(
    (e: React.DragEvent, slotId: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragOverSlotId !== slotId) setDragOverSlotId(slotId);
    },
    [dragOverSlotId]
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverSlotId(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, slotId: string) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverSlotId(null);
      if (e.dataTransfer.files.length > 0) handleFileDrop(slotId, e.dataTransfer.files);
    },
    [handleFileDrop]
  );

  const handleVariantDropZoneDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setVariantDropZoneDragOver(false);
      const droppedFiles = e.dataTransfer.files;
      if (droppedFiles.length === 0) return;

      const emptySlot: FileSlot = {
        id: 'tmp',
        type: 'variant',
        files: [],
        label: '',
        contentTypeId: ''
      };
      const result = validateFileDrop(emptySlot, Array.from(droppedFiles), '', masterData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      const newId = `variant_${Date.now()}`;
      setFileSlots((prev) => [
        ...prev,
        { id: newId, type: 'variant', files: result.files, label: '', contentTypeId: '' }
      ]);
      setSelectedSlotId(newId);
    },
    [masterData, setError]
  );

  const resetSlots = useCallback(() => {
    resetPreviewUrls();
    resetZipContents();
    setFileSlots([{ id: 'main', type: 'main', files: [], label: '', contentTypeId: '' }]);
    setSelectedSlotId('main');
    setZipContentMap(new Map());
  }, [resetPreviewUrls, resetZipContents]);

  return {
    fileSlots,
    setFileSlots,
    mainSlotZipHasNonImages,
    rejectedDrop,
    clearRejectedDrop,
    selectedSlotId,
    setSelectedSlotId,
    dragOverSlotId,
    variantDropZoneDragOver,
    setVariantDropZoneDragOver,
    slotListHeights,
    previewUrls,
    zipContents,
    collapsedZips,
    setCollapsedZips,
    updateSlot,
    addVariantSlot,
    removeSlot,
    handleFileDrop,
    removeFile,
    clearSlotFiles,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleVariantDropZoneDrop,
    startResize,
    resetSlots
  };
}
