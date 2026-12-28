import { useMemo } from 'react';
import type { FileSlot } from '../../../utils/fileUtils';
import type { ExistingEditSlot, NewEditVariantSlot } from '../../../hooks/useEditFileSlots';
import { useZipContents } from '../../../hooks/useZipContents';

/**
 * 既存スロットへの新規追加ファイルと新規バリアントスロット両方を合わせて、
 * アーカイブ (zip) のエントリ情報を取得する。
 */
export function useNewFileZipContents(
  existingSlots: ExistingEditSlot[],
  newFilesPerSlot: Record<string, File[]>,
  newVariantSlots: NewEditVariantSlot[]
) {
  const newFileSlotsForZip = useMemo<FileSlot[]>(() => {
    const result: FileSlot[] = [];
    for (const s of existingSlots) {
      const nf = newFilesPerSlot[s.id] ?? [];
      if (nf.length > 0)
        result.push({
          id: s.id,
          type: s.kind === 'existing-main' ? 'main' : 'variant',
          files: nf,
          label: s.label ?? '',
          contentTypeId: ''
        });
    }
    for (const s of newVariantSlots) {
      if (s.files.length > 0)
        result.push({
          id: s.id,
          type: 'variant',
          files: s.files,
          label: s.label,
          contentTypeId: s.contentTypeId
        });
    }
    return result;
  }, [existingSlots, newFilesPerSlot, newVariantSlots]);

  return useZipContents(newFileSlotsForZip);
}
