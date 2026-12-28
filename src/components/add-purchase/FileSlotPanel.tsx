import { FilePlus2 } from 'lucide-react';
import type { useFileSlots } from '../../hooks/useFileSlots';
import { FileSlotCard } from './FileSlotCard';
import { cn } from '@/lib/utils';

interface Props {
  files: ReturnType<typeof useFileSlots>;
  onSetThumbnail: (file: File, previewUrl: string, entryName?: string) => void;
  onClearFiles: (slotId: string) => void;
}

function handleZipToggle(key: string, setCollapsedZips: Props['files']['setCollapsedZips']) {
  setCollapsedZips((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
}

export function FileSlotPanel({ files, onSetThumbnail, onClearFiles }: Props) {
  return (
    <div className='w-80 shrink-0 overflow-y-auto px-3 pb-4'>
      {files.fileSlots.map((slot, index) => (
        <div key={slot.id} className={index === 0 ? 'mt-5' : undefined}>
          <FileSlotCard
            slot={slot}
            index={index}
            isSelected={files.selectedSlotId === slot.id}
            isDragOver={files.dragOverSlotId === slot.id}
            previewUrls={files.previewUrls}
            zipContents={files.zipContents}
            collapsedZips={files.collapsedZips}
            onSelect={() => files.setSelectedSlotId(slot.id)}
            onDragOver={files.handleDragOver}
            onDragLeave={files.handleDragLeave}
            onDrop={files.handleDrop}
            onFileDrop={files.handleFileDrop}
            onRemoveFile={files.removeFile}
            onRemoveSlot={files.removeSlot}
            onZipToggle={(key) => handleZipToggle(key, files.setCollapsedZips)}
            onClearFiles={onClearFiles}
            onSetThumbnail={onSetThumbnail}
          />
        </div>
      ))}

      <button
        type='button'
        className={cn(
          'w-full py-2.5 rounded-lg border-2 border-dashed text-sm text-muted-foreground',
          'hover:text-foreground hover:border-primary/50 hover:bg-primary/5 transition-colors',
          'flex items-center justify-center gap-2',
          files.variantDropZoneDragOver && 'border-primary bg-primary/5 text-primary'
        )}
        onClick={files.addVariantSlot}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          files.setVariantDropZoneDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          // ボタン内の子要素（アイコン等）への移動は無視
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            files.setVariantDropZoneDragOver(false);
          }
        }}
        onDrop={files.handleVariantDropZoneDrop}
      >
        <FilePlus2 className='w-4 h-4' />
        差分を追加（ドロップも可）
      </button>
    </div>
  );
}
