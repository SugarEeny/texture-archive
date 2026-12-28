import { useState } from 'react';
import {
  FileSlot,
  ZipEntryInfo,
  formatSize,
  isEntryContainerFile,
  getFileTypeLabel
} from '../../utils/fileUtils';
import { cn } from '@/lib/utils';
import { FileListModal, type ThumbnailChoice } from '../FileListModal';
import { SlotHeader } from './FileSlotCard/SlotHeader';
import { SlotDropZone } from './FileSlotCard/SlotDropZone';
import { SlotFileSummary } from './FileSlotCard/SlotFileSummary';

function handlePick(choice: ThumbnailChoice, onSetThumbnail: FileSlotCardProps['onSetThumbnail']) {
  if (choice.kind !== 'file') return;
  onSetThumbnail?.(choice.file, choice.previewUrl, choice.entryName);
}

interface FileSlotCardProps {
  slot: FileSlot;
  index: number;
  isSelected: boolean;
  isDragOver: boolean;
  previewUrls: Map<string, string>;
  zipContents: Map<string, ZipEntryInfo[]>;
  collapsedZips: Set<string>;
  onSelect: () => void;
  onDragOver: (e: React.DragEvent, slotId: string) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, slotId: string) => void;
  onFileDrop: (slotId: string, files: FileList | File[]) => void;
  onRemoveFile: (slotId: string, fileIndex: number) => void;
  onRemoveSlot: (slotId: string) => void;
  onZipToggle: (key: string) => void;
  onClearFiles: (slotId: string) => void;
  onSetThumbnail?: (file: File, previewUrl: string, entryName?: string) => void;
}

export function FileSlotCard({
  slot,
  index,
  isSelected,
  isDragOver,
  previewUrls,
  zipContents,
  onSelect,
  onDragOver,
  onDragLeave,
  onDrop,
  onFileDrop,
  onRemoveFile,
  onRemoveSlot,
  onClearFiles,
  onSetThumbnail
}: FileSlotCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const hasFiles = slot.files.length > 0;
  const hasArchive = slot.files.some((f) => isEntryContainerFile(f.name));
  const archiveFile = slot.files.find((f) => isEntryContainerFile(f.name));
  const firstPreview = slot.files
    .map((f) => previewUrls.get(`${slot.id}_${f.name}_${f.size}`))
    .find(Boolean);
  const archivePreviewKey = archiveFile ? `${slot.id}_${archiveFile.name}_${archiveFile.size}` : '';
  const zipEntryCount = archiveFile ? (zipContents.get(archivePreviewKey)?.length ?? null) : null;

  return (
    <>
      <div
        id={`slot-${slot.id}`}
        className={cn(
          'rounded-lg border-2 border-l-4 cursor-pointer transition-colors mb-2',
          isSelected
            ? 'border-primary bg-primary/5'
            : slot.type === 'main'
              ? 'border-border border-l-primary bg-card hover:border-primary/40'
              : 'border-border border-l-muted-foreground/30 bg-card hover:border-primary/40',
          isDragOver && 'border-dashed border-primary bg-primary-soft'
        )}
        onClick={onSelect}
        onDragOver={(e) => onDragOver(e, slot.id)}
        onDragLeave={onDragLeave}
        onDrop={(e) => onDrop(e, slot.id)}
      >
        {/* isDragOver 中は子要素への drag イベント到達を防ぎ、ガタつきを防止（contents でレイアウト透過） */}
        <div className={cn('contents', isDragOver && 'pointer-events-none')}>
          <SlotHeader slot={slot} index={index} onRemoveSlot={onRemoveSlot} />
          {!hasFiles && <SlotDropZone slot={slot} onFileDrop={onFileDrop} />}
          {hasFiles && (
            <SlotFileSummary
              slot={slot}
              firstPreview={firstPreview}
              hasArchive={hasArchive}
              typeLabel={getFileTypeLabel(slot.files)}
              zipEntryCount={zipEntryCount}
              totalSize={formatSize(slot.files.reduce((acc, f) => acc + f.size, 0))}
              onOpenModal={() => setIsModalOpen(true)}
              onClearFiles={onClearFiles}
              onFileDrop={onFileDrop}
            />
          )}
        </div>
      </div>

      <FileListModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        source={{ slotId: slot.id, localFiles: slot.files, zipContents, previewUrls }}
        current={{ file: slot.thumbnailFile, entryName: slot.thumbnailEntryName }}
        onPick={(choice) => handlePick(choice, onSetThumbnail)}
        onRemoveLocalFile={(i) => onRemoveFile(slot.id, i)}
      />
    </>
  );
}
