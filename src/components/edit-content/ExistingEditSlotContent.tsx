import { useState, useMemo } from 'react';
import { fileDisplayName } from '../../utils/fileDisplayName';
import { cn } from '../../lib/utils';
import { isArchiveFile, isPdfFileName, isEntryContainerFile } from '../../utils/fileUtils';
import type { ZipEntryInfo } from '../../utils/fileUtils';
import type { ExistingEditSlot } from '../../hooks/useEditFileSlots';
import type { ArchiveEntry } from '../../types/ui';
import {
  imageFilePageEntries,
  pagePreviewUrl
} from './ExistingEditSlotContent/variantPageThumbnail';
import { FullDropZone } from './ExistingEditSlotContent/FullDropZone';
import { NewFileArchiveGroup } from './ExistingEditSlotContent/NewFileArchiveGroup';
import { ExistingArchiveGroup } from './ExistingEditSlotContent/ExistingArchiveGroup';
import { ExistingPdfGroup } from './ExistingEditSlotContent/ExistingPdfGroup';
import { ExistingFileRow } from './ExistingEditSlotContent/ExistingFileRow';
import { NewFileRow } from './ExistingEditSlotContent/NewFileRow';
import { useContainerDragState } from './ExistingEditSlotContent/useContainerDragState';

export { FullDropZone } from './ExistingEditSlotContent/FullDropZone';

interface Props {
  slot: ExistingEditSlot;
  newFiles: File[];
  deletedFileIndices: Set<number>;
  /** cbz エントリ単位の削除済みエントリ名（key: fileIndex, value: 削除エントリ名セット） */
  deletedEntriesPerFile?: Map<number, Set<string>>;
  archiveEntriesMap?: Map<number, ArchiveEntry[]>;
  /** 新規追加アーカイブファイルのエントリ（key: `${slotId}_${fileName}_${fileSize}`） */
  newZipContents?: Map<string, ZipEntryInfo[]>;
  onDeleteExistingFile: (slotId: string, fileIndex: number) => void;
  onRestoreExistingFile: (slotId: string, fileIndex: number) => void;
  onDeleteExistingEntry?: (slotId: string, fileIndex: number, entryName: string) => void;
  onRestoreExistingEntry?: (slotId: string, fileIndex: number, entryName: string) => void;
  onAddFiles: (slotId: string, files: File[]) => void;
  onRemoveNewFile: (slotId: string, fileIndex: number) => void;
  thumbnailContentId?: number;
  thumbnailEntryName?: string;
  hasThumbnail?: boolean;
  onSetThumbnailFromPage?: (
    slotId: string,
    page: number,
    preview: string,
    entryName: string
  ) => void;
  /** 'image' のとき個別画像ファイルをページとして扱いサムネ設定を有効化 */
  slotContentTypeId?: string;
}

export function ExistingEditSlotContent({
  slot,
  newFiles,
  deletedFileIndices,
  deletedEntriesPerFile,
  archiveEntriesMap,
  newZipContents,
  onDeleteExistingFile,
  onRestoreExistingFile,
  onDeleteExistingEntry,
  onRestoreExistingEntry,
  onAddFiles,
  onRemoveNewFile,
  thumbnailContentId,
  thumbnailEntryName,
  hasThumbnail,
  onSetThumbnailFromPage,
  slotContentTypeId
}: Props) {
  const hasFiles = slot.files.length > 0 || newFiles.length > 0;
  const [collapsedArchives, setCollapsedArchives] = useState<Set<string>>(new Set());

  // image タイプ: 個別ファイルを page 番号にマップ（fetch 不要の同期計算）
  const imagePageMap = useMemo(() => {
    if (slotContentTypeId !== 'image') return null;
    const entries = imageFilePageEntries(slot.files);
    return new Map(entries.map((e) => [e.name, e.page]));
  }, [slotContentTypeId, slot.files]);
  const { isDraggingOver, handlers } = useContainerDragState((files) => onAddFiles(slot.id, files));

  const toggleArchive = (key: string) => {
    setCollapsedArchives((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (!hasFiles) {
    return (
      <div className='flex-1 min-h-0 overflow-y-auto'>
        <FullDropZone slotId={slot.id} onDrop={onAddFiles} />
      </div>
    );
  }

  return (
    <div className='flex-1 min-h-0 overflow-y-auto' {...handlers}>
      <div
        className={cn('py-1 divide-y divide-border/30 min-h-full', isDraggingOver && 'opacity-50')}
      >
        {slot.files.map((f) => {
          const isDeleted = deletedFileIndices.has(f.fileIndex);
          // name は判定・照合用の保存名。画面に出す名前だけ元の名前を優先する（鍵には使わない）
          const name = f.fileName ?? `ファイル#${f.fileIndex}`;
          const displayName = fileDisplayName(f) ?? name;
          if (isArchiveFile(name)) {
            const archiveKey = `existing_${f.fileIndex}`;
            return (
              <ExistingArchiveGroup
                key={f.fileIndex}
                fileName={displayName}
                entries={archiveEntriesMap?.get(f.fileIndex) ?? []}
                isDeleted={isDeleted}
                isCollapsed={collapsedArchives.has(archiveKey)}
                deletedEntries={deletedEntriesPerFile?.get(f.fileIndex)}
                onDelete={() => onDeleteExistingFile(slot.id, f.fileIndex)}
                onRestore={() => onRestoreExistingFile(slot.id, f.fileIndex)}
                onToggle={() => toggleArchive(archiveKey)}
                onDeleteEntry={
                  onDeleteExistingEntry
                    ? (entryName) => onDeleteExistingEntry(slot.id, f.fileIndex, entryName)
                    : undefined
                }
                onRestoreEntry={
                  onRestoreExistingEntry
                    ? (entryName) => onRestoreExistingEntry(slot.id, f.fileIndex, entryName)
                    : undefined
                }
                thumbnailContentId={thumbnailContentId}
                thumbnailEntryName={thumbnailEntryName}
                hasThumbnail={hasThumbnail}
                onSetThumbnailFromPage={
                  thumbnailContentId && onSetThumbnailFromPage
                    ? (page, preview, entryName) =>
                        onSetThumbnailFromPage(slot.id, page, preview, entryName)
                    : undefined
                }
              />
            );
          }
          if (isPdfFileName(name)) {
            const pdfKey = `existing_${f.fileIndex}`;
            return (
              <ExistingPdfGroup
                key={f.fileIndex}
                fileName={displayName}
                pageCount={f.length ?? 0}
                isDeleted={isDeleted}
                isCollapsed={collapsedArchives.has(pdfKey)}
                onDelete={() => onDeleteExistingFile(slot.id, f.fileIndex)}
                onRestore={() => onRestoreExistingFile(slot.id, f.fileIndex)}
                onToggle={() => toggleArchive(pdfKey)}
                thumbnailContentId={thumbnailContentId}
                thumbnailEntryName={thumbnailEntryName}
                hasThumbnail={hasThumbnail}
                onSetThumbnailFromPage={
                  thumbnailContentId && onSetThumbnailFromPage
                    ? (page, preview, entryName) =>
                        onSetThumbnailFromPage(slot.id, page, preview, entryName)
                    : undefined
                }
              />
            );
          }
          const page = imagePageMap?.get(name);
          const handlePick =
            page !== undefined && thumbnailContentId && onSetThumbnailFromPage
              ? () =>
                  onSetThumbnailFromPage(
                    slot.id,
                    page,
                    pagePreviewUrl(thumbnailContentId, page),
                    name
                  )
              : undefined;
          return (
            <ExistingFileRow
              key={f.fileIndex}
              fileName={displayName}
              fileSize={f.fileSize}
              isDeleted={isDeleted}
              onDelete={() => onDeleteExistingFile(slot.id, f.fileIndex)}
              onRestore={() => onRestoreExistingFile(slot.id, f.fileIndex)}
              onPick={handlePick}
              isThumbnail={name === thumbnailEntryName}
              hasThumbnail={hasThumbnail}
            />
          );
        })}
        {newFiles.map((f, i) => {
          if (isEntryContainerFile(f.name)) {
            const newArchiveKey = `new_${f.name}_${f.size}`;
            return (
              <NewFileArchiveGroup
                key={i}
                slotId={slot.id}
                file={f}
                fileIndex={i}
                entries={newZipContents?.get(`${slot.id}_${f.name}_${f.size}`) ?? []}
                isCollapsed={collapsedArchives.has(newArchiveKey)}
                onRemove={() => onRemoveNewFile(slot.id, i)}
                onToggle={() => toggleArchive(newArchiveKey)}
              />
            );
          }
          return <NewFileRow key={i} file={f} onRemove={() => onRemoveNewFile(slot.id, i)} />;
        })}
      </div>
    </div>
  );
}
