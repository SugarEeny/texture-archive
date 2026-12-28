import type { BookmarkCarryPreviewBody } from '../../services/api/bookmarkCarryApi';
import type { FileRebuildRoute } from '../../components/edit-content/confirm/buildEditConfirmView';
import { isImageContentType } from '../../utils/contentTypeGroups';
import { buildEditKeepManifests, type BuildEditKeepManifestsInput } from './buildEditKeepManifests';

export interface BookmarkCarryPreviewInput extends BuildEditKeepManifestsInput {
  contentId: number;
  contentTypeId: string;
}

/**
 * 確認モーダルがブックマークの行方を問い合わせる body と、再構築の固定文言を分ける入力。
 * keep は確定で送るもの（buildEditKeepManifests）と同じ。newFiles はスロットに積んだ新しいファイルの名前
 */
export function buildBookmarkCarryPreviewInput(input: BookmarkCarryPreviewInput): {
  body: BookmarkCarryPreviewBody;
  fileRebuildRoute: FileRebuildRoute;
} {
  const { contentId, contentTypeId, slots } = input;
  const { slot0Keep, variantKeepBySlotId } = buildEditKeepManifests(input);
  const namesOf = (slotId: string) =>
    (slots.newFilesPerSlot?.[slotId] ?? []).map((f) => ({ name: f.name }));
  const body: BookmarkCarryPreviewBody = {
    slots: [{ contentId, keep: slot0Keep, newFiles: namesOf('main') }]
  };
  for (const s of slots.existingSlots) {
    const keep = variantKeepBySlotId[s.id];
    if (keep && s.contentId != null) {
      body.slots.push({ contentId: s.contentId, keep, newFiles: namesOf(s.id) });
    }
  }
  const deletedAnyFile = Object.values(slots.deletedExistingFilesPerSlot ?? {}).some(
    (set) => set.size > 0
  );
  const deletedAnyEntry = Object.values(slots.deletedEntriesPerSlot ?? {}).some((byFile) =>
    [...byFile.values()].some((set) => set.size > 0)
  );
  return {
    body,
    fileRebuildRoute: {
      hasDeletion: deletedAnyFile || deletedAnyEntry,
      unit: isImageContentType(contentTypeId) ? 'page' : 'file'
    }
  };
}
