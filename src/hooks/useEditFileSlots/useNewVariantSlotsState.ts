import { useState, useCallback, useRef, useEffect } from 'react';
import { safeRandomUUID } from '../../utils/uuid';
import type { NewEditVariantSlot, UseEditFileSlotsOptions } from './types';
import { validateFileDrop } from '../useFileSlots/validateFileDrop';

export function useNewVariantSlotsState(options?: UseEditFileSlotsOptions) {
  const [newVariantSlots, setNewVariantSlots] = useState<NewEditVariantSlot[]>([]);

  // latest ref 同期（コールバックはイベント発火時に読むため effect 同期で十分）
  const optionsRef = useRef(options);
  const newVariantSlotsRef = useRef(newVariantSlots);
  useEffect(() => {
    optionsRef.current = options;
    newVariantSlotsRef.current = newVariantSlots;
  });

  const addNewVariantSlot = useCallback(() => {
    const id = `new-variant-${safeRandomUUID()}`;
    setNewVariantSlots((prev) => [
      ...prev,
      {
        id,
        label: '',
        files: [],
        contentTypeId: '',
        maturityRatingId: '',
        score: null,
        creators: [],
        tags: []
      }
    ]);
  }, []);

  const removeNewVariantSlot = useCallback((slotId: string) => {
    setNewVariantSlots((prev) => prev.filter((s) => s.id !== slotId));
  }, []);

  const addFilesToNewVariant = useCallback((slotId: string, files: File[]) => {
    const opts = optionsRef.current;
    const slot = newVariantSlotsRef.current.find((s) => s.id === slotId);
    // 追加ページ(useFileSlots.ts)のバリアントと同じく、自身の作品形式のみで検証する。
    // 未選択('')時は validateFileDrop が拡張子 accept をスキップし、
    // manga/cg の複数アーカイブ禁止は masterData 由来のブランチ（validateFileDrop:69-85）が担う。
    const effectiveTypeId = slot?.contentTypeId || '';

    // slot.files は実 File 配列（.name を持つ）なのでそのまま渡せる
    const syntheticSlot = { files: slot?.files ?? [] };
    const result = validateFileDrop(
      syntheticSlot,
      files,
      effectiveTypeId,
      opts?.masterData ?? null
    );
    if (!result.ok) {
      opts?.setError?.(result.error);
      return;
    }
    opts?.setError?.(null);
    setNewVariantSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, files: [...s.files, ...result.files] } : s))
    );
  }, []);

  const removeFileFromNewVariant = useCallback((slotId: string, fileIndex: number) => {
    setNewVariantSlots((prev) =>
      prev.map((s) => {
        if (s.id !== slotId) return s;
        const removedFile = s.files[fileIndex];
        const next = { ...s, files: s.files.filter((_, i) => i !== fileIndex) };
        // サムネ元ファイルが削除されたらサムネをクリア（useFileSlots.ts:136-141 をミラー）
        if (removedFile && s.thumbnailFile === removedFile) {
          next.thumbnailFile = null;
          next.thumbnailPreview = undefined;
          next.thumbnailEntryName = undefined;
        }
        return next;
      })
    );
  }, []);

  const updateNewVariantLabel = useCallback((slotId: string, label: string) => {
    setNewVariantSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, label } : s)));
  }, []);

  const setNewVariantThumbnail = useCallback(
    (slotId: string, file: File, preview: string, entryName?: string) => {
      setNewVariantSlots((prev) =>
        prev.map((s) =>
          s.id === slotId
            ? {
                ...s,
                thumbnailFile: file,
                thumbnailPreview: preview,
                thumbnailEntryName: entryName,
                isThumbnailManual: true
              }
            : s
        )
      );
    },
    []
  );

  const clearNewVariantThumbnail = useCallback((slotId: string) => {
    setNewVariantSlots((prev) =>
      prev.map((s) =>
        s.id === slotId
          ? {
              ...s,
              thumbnailFile: null,
              thumbnailPreview: undefined,
              thumbnailEntryName: undefined,
              isThumbnailManual: false
            }
          : s
      )
    );
  }, []);

  const resetNewVariantThumbnail = useCallback((slotId: string) => {
    setNewVariantSlots((prev) =>
      prev.map((s) =>
        s.id === slotId
          ? {
              ...s,
              thumbnailFile: undefined,
              thumbnailPreview: undefined,
              thumbnailEntryName: undefined,
              isThumbnailManual: false
            }
          : s
      )
    );
  }, []);

  const updateNewVariantSlot = useCallback(
    (
      slotId: string,
      changes: Partial<
        Pick<
          NewEditVariantSlot,
          'contentTypeId' | 'maturityRatingId' | 'score' | 'creators' | 'tags' | 'label'
        >
      >
    ) => {
      setNewVariantSlots((prev) => prev.map((s) => (s.id === slotId ? { ...s, ...changes } : s)));
    },
    []
  );

  return {
    newVariantSlots,
    addNewVariantSlot,
    removeNewVariantSlot,
    addFilesToNewVariant,
    removeFileFromNewVariant,
    updateNewVariantLabel,
    updateNewVariantSlot,
    setNewVariantThumbnail,
    clearNewVariantThumbnail,
    resetNewVariantThumbnail
  };
}
