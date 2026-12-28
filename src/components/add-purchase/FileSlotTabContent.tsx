import { FileSlot, ZipEntryInfo, isEntryContainerFile } from '../../utils/fileUtils';
import { DropZone } from './FileSlotTabContent/DropZone';
import { FileRow } from './FileSlotTabContent/FileRow';
import { ArchiveFileGroup } from './FileSlotTabContent/ArchiveFileGroup';
import { useAutoThumbnail } from './FileSlotTabContent/useAutoThumbnail';
import { useContainerDropZone } from './FileSlotTabContent/useContainerDropZone';
import { CollectedFilesSlotBody } from './FileSlotTabContent/CollectedFilesSlotBody';

interface Props {
  slot: FileSlot;
  previewUrls: Map<string, string>;
  zipContents: Map<string, ZipEntryInfo[]>;
  collapsedZips: Set<string>;
  onFileDrop: (slotId: string, files: FileList | File[]) => void;
  onSetThumbnail: (file: File, previewUrl: string, entryName?: string) => void;
  onOpenFileModal: (slotId: string, initialFile?: File) => void;
  onPreviewFile: (file: File, previewUrl: string) => void;
  onRemoveFile: (slotId: string, fileIndex: number) => void;
  onZipToggle: (key: string) => void;
  /** 採録の作品ファイル（束）を外す。サムネイルと作品形式は残す */
  onRemoveCollected: (slotId: string) => void;
}

export function FileSlotTabContent({
  slot,
  previewUrls,
  zipContents,
  collapsedZips,
  onFileDrop,
  onSetThumbnail,
  onOpenFileModal,
  onRemoveFile,
  onZipToggle,
  onRemoveCollected
}: Props) {
  const hasFiles = slot.files.length > 0;
  const hasArchive = slot.files.some((f) => isEntryContainerFile(f.name));

  // サムネイル状態はスロット自身から読む
  const thumbnailFile = slot.thumbnailFile ?? null;
  const thumbnailEntryName = slot.thumbnailEntryName;

  useAutoThumbnail({ slot, previewUrls, zipContents, onSetThumbnail });
  const { isDroppingFiles, dragHandlers } = useContainerDropZone({
    hasFiles,
    hasArchive,
    slotId: slot.id,
    onFileDrop
  });

  // 採録の作品ファイルが載っているスロットは、手元ファイルの一覧の代わりにまとめカードだけを出す
  // （1 スロットに手元と作品ファイルを混ぜない）。外側のドロップの受け口は付けない —— 付けると
  // まとめカードの置き換え確認を通らずに手元ファイルへ差し替わる
  if (slot.collectedFiles) {
    return (
      <div className='flex-1 min-h-0 overflow-y-auto p-3'>
        <CollectedFilesSlotBody
          collectedFiles={slot.collectedFiles}
          onRemove={() => onRemoveCollected(slot.id)}
          onReplace={(files) => onFileDrop(slot.id, files)}
        />
      </div>
    );
  }

  return (
    <div className='flex-1 min-h-0 overflow-y-auto' {...dragHandlers}>
      {!hasFiles && (
        <DropZone slotId={slot.id} onFileDrop={onFileDrop} isDragging={isDroppingFiles} />
      )}
      {hasFiles && (
        <div className='py-1 divide-y divide-border/30 min-h-full'>
          {slot.files.map((file, index) => {
            const previewKey = `${slot.id}_${file.name}_${file.size}`;

            if (isEntryContainerFile(file.name)) {
              const entries = zipContents.get(previewKey) ?? [];
              return (
                <ArchiveFileGroup
                  key={previewKey}
                  file={file}
                  slotId={slot.id}
                  fileIndex={index}
                  archiveKey={previewKey}
                  entries={entries}
                  collapsedZips={collapsedZips}
                  thumbnailFile={thumbnailFile}
                  thumbnailEntryName={thumbnailEntryName}
                  onSetThumbnail={onSetThumbnail}
                  onRemoveFile={onRemoveFile}
                  onZipToggle={onZipToggle}
                />
              );
            }

            const previewUrl = previewUrls.get(previewKey);
            // エントリがサムネイルのときは通常ファイル行をハイライトしない
            const isThumbnail = thumbnailFile === file && !thumbnailEntryName;
            return (
              <FileRow
                key={previewKey}
                file={file}
                slotId={slot.id}
                fileIndex={index}
                previewUrl={previewUrl}
                isThumbnail={isThumbnail}
                hasThumbnail={!!thumbnailFile}
                onSetThumbnail={onSetThumbnail}
                onOpenFileModal={onOpenFileModal}
                onRemoveFile={onRemoveFile}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
