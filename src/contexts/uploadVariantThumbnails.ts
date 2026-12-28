import type { FileSlot } from '../utils/fileUtils';
import { apiFetch } from '../services/apiFetch';

export async function uploadVariantThumbnails(
  variantIds: Array<{ slotIndex: number; id: number }>,
  fileSlots: FileSlot[]
): Promise<void> {
  await Promise.all(
    variantIds.map(async ({ slotIndex, id }) => {
      const slot = fileSlots[slotIndex];
      if (!slot?.thumbnailFile) return;
      await apiFetch(`/api/contents/${id}/thumbnail`, {
        method: 'POST',
        headers: { 'Content-Type': slot.thumbnailFile.type || 'image/jpeg' },
        body: slot.thumbnailFile
      });
    })
  );
}
