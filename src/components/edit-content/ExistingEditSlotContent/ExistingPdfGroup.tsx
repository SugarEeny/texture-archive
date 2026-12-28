import { pdfPageEntries, pagePreviewUrl } from './variantPageThumbnail';
import { ExistingArchiveHeader } from './ExistingArchiveHeader';
import { ExistingArchiveEntryRow } from './ExistingArchiveEntryRow';

interface Props {
  fileName: string;
  pageCount: number;
  isDeleted: boolean;
  isCollapsed: boolean;
  onDelete: () => void;
  onRestore: () => void;
  onToggle: () => void;
  thumbnailContentId?: number;
  thumbnailEntryName?: string;
  hasThumbnail?: boolean;
  onSetThumbnailFromPage?: (page: number, previewUrl: string, entryName: string) => void;
}

export function ExistingPdfGroup({
  fileName,
  pageCount,
  isDeleted,
  isCollapsed,
  onDelete,
  onRestore,
  onToggle,
  thumbnailContentId,
  thumbnailEntryName,
  hasThumbnail,
  onSetThumbnailFromPage
}: Props) {
  const entries = pdfPageEntries(pageCount);

  const handlePick = (page: number, entryName: string) => {
    if (!thumbnailContentId || !onSetThumbnailFromPage) return;
    onSetThumbnailFromPage(page, pagePreviewUrl(thumbnailContentId, page), entryName);
  };

  return (
    <>
      <ExistingArchiveHeader
        fileName={fileName}
        entryCount={pageCount}
        isDeleted={isDeleted}
        isCollapsed={isCollapsed}
        onDelete={onDelete}
        onRestore={onRestore}
        onToggle={onToggle}
      />
      {!isCollapsed &&
        entries.map((entry) => (
          <ExistingArchiveEntryRow
            key={entry.name}
            entry={entry}
            isImage={true}
            isThumbnail={entry.name === thumbnailEntryName}
            hasThumbnail={hasThumbnail ?? false}
            onPick={() => handlePick(entry.page, entry.name)}
          />
        ))}
    </>
  );
}
