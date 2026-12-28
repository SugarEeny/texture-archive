import type { KeepEntry } from '../../contexts/UploadQueueContext';
import { buildKeepManifest, type BuildKeepManifestInput } from './buildKeepManifest';

type ArchiveEntriesMap = BuildKeepManifestInput['archiveEntriesMap'];

export interface EditKeepSlots {
  existingSlots: {
    id: string;
    kind: string;
    contentId?: number | null;
    markedForDeletion?: boolean;
    files?: BuildKeepManifestInput['mainSlotFiles'];
  }[];
  deletedExistingFilesPerSlot?: Record<string, Set<number>>;
  deletedEntriesPerSlot?: Record<string, Map<number, Set<string>>>;
  newFilesPerSlot?: Record<string, File[]>;
}

export interface BuildEditKeepManifestsInput {
  mainSlotFiles: BuildKeepManifestInput['mainSlotFiles'];
  slots: EditKeepSlots;
  archiveEntriesPerSlot: Record<string, ArchiveEntriesMap>;
}

const NO_FILES = new Set<number>();
const NO_ENTRIES = new Map<number, Set<string>>();
const NO_ARCHIVE: ArchiveEntriesMap = new Map();

/**
 * 編集の確定で finalize へ渡す keep マニフェスト（確定とブックマークの行方のプレビューで共用）。
 *
 * - main: 削除が無ければ null（全置換のまま）
 * - 既存バリアント: ファイルの変更があれば常に作る（削除なしの追加も APPEND にするため）
 */
export function buildEditKeepManifests({
  mainSlotFiles,
  slots,
  archiveEntriesPerSlot
}: BuildEditKeepManifestsInput): {
  slot0Keep: KeepEntry[] | null;
  variantKeepBySlotId: Record<string, KeepEntry[]>;
} {
  const {
    existingSlots,
    deletedExistingFilesPerSlot: deletedFiles,
    deletedEntriesPerSlot: deletedEntries,
    newFilesPerSlot: newFiles
  } = slots;
  const slot0Keep = buildKeepManifest({
    mainSlotFiles,
    deletedFileIndices: deletedFiles?.['main'] ?? NO_FILES,
    deletedEntriesPerFile: deletedEntries?.['main'] ?? NO_ENTRIES,
    archiveEntriesMap: archiveEntriesPerSlot['main'] ?? NO_ARCHIVE
  });

  const variantKeepBySlotId: Record<string, KeepEntry[]> = {};
  for (const s of existingSlots) {
    if (s.kind !== 'existing-variant' || s.contentId == null || s.markedForDeletion) continue;
    const slotDeletedFiles = deletedFiles?.[s.id] ?? NO_FILES;
    const slotDeletedEntries = deletedEntries?.[s.id] ?? NO_ENTRIES;
    const hasNewFiles = (newFiles?.[s.id]?.length ?? 0) > 0;
    const hasDeletedEntries = [...slotDeletedEntries.values()].some((e) => e.size > 0);
    if (!hasNewFiles && slotDeletedFiles.size === 0 && !hasDeletedEntries) continue;

    const variantKeep = buildKeepManifest({
      mainSlotFiles: s.files ?? [],
      deletedFileIndices: slotDeletedFiles,
      deletedEntriesPerFile: slotDeletedEntries,
      archiveEntriesMap: archiveEntriesPerSlot[s.id] ?? NO_ARCHIVE,
      forceKeepAll: true // 追加のみでも全既存エントリを APPEND
    });
    if (variantKeep !== null) variantKeepBySlotId[s.id] = variantKeep;
  }
  return { slot0Keep, variantKeepBySlotId };
}
