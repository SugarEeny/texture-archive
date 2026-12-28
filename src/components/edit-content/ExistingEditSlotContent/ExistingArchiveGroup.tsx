import { isImageFile } from '../../../utils/fileUtils';
import { imagePageNumber, pagePreviewUrl } from './variantPageThumbnail';
import { ExistingArchiveHeader } from './ExistingArchiveHeader';
import { ExistingArchiveEntryRow } from './ExistingArchiveEntryRow';
import type { ArchiveEntry } from '../../../types/ui';

interface Props {
  fileName: string;
  entries: ArchiveEntry[];
  isDeleted: boolean;
  isCollapsed: boolean;
  /** エントリ単位の削除済み名前セット */
  deletedEntries?: Set<string>;
  onDelete: () => void;
  onRestore: () => void;
  onToggle: () => void;
  onDeleteEntry?: (entryName: string) => void;
  onRestoreEntry?: (entryName: string) => void;
  thumbnailContentId?: number;
  thumbnailEntryName?: string;
  hasThumbnail?: boolean;
  onSetThumbnailFromPage?: (page: number, previewUrl: string, entryName: string) => void;
}

export function ExistingArchiveGroup({
  fileName,
  entries,
  isDeleted,
  isCollapsed,
  deletedEntries,
  onDelete,
  onRestore,
  onToggle,
  onDeleteEntry,
  onRestoreEntry,
  thumbnailContentId,
  thumbnailEntryName,
  hasThumbnail,
  onSetThumbnailFromPage
}: Props) {
  const handlePick = (entry: ArchiveEntry) => {
    if (!thumbnailContentId || !onSetThumbnailFromPage) return;
    const page = imagePageNumber(entries, entry.name);
    if (page === null) return;
    onSetThumbnailFromPage(page, pagePreviewUrl(thumbnailContentId, page), entry.name);
  };

  return (
    <>
      <ExistingArchiveHeader
        fileName={fileName}
        entryCount={entries.length}
        isDeleted={isDeleted}
        isCollapsed={isCollapsed}
        onDelete={onDelete}
        onRestore={onRestore}
        onToggle={onToggle}
      />
      {!isCollapsed &&
        entries.map((entry) => {
          const entryDeleted = deletedEntries?.has(entry.name) ?? false;
          return (
            <ExistingArchiveEntryRow
              key={entry.name}
              entry={entry}
              isImage={isImageFile(entry.name)}
              isThumbnail={entry.name === thumbnailEntryName}
              hasThumbnail={hasThumbnail ?? false}
              isDeleted={entryDeleted}
              onPick={() => handlePick(entry)}
              onDelete={onDeleteEntry ? () => onDeleteEntry(entry.name) : undefined}
              onRestore={onRestoreEntry ? () => onRestoreEntry(entry.name) : undefined}
            />
          );
        })}
    </>
  );
}
