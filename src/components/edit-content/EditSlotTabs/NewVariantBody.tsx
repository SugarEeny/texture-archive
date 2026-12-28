import { useMemo } from 'react';
import { cn } from '../../../lib/utils';
import type { FileSlot, ZipEntryInfo } from '../../../utils/fileUtils';
import { isEntryContainerFile } from '../../../utils/fileUtils';
import type { useEditFileSlots } from '../../../hooks/useEditFileSlots';
import { usePreviewUrls } from '../../../hooks/usePreviewUrls';
import { useAutoThumbnail } from '../../add-purchase/FileSlotTabContent/useAutoThumbnail';
import { FileRow } from '../../add-purchase/FileSlotTabContent/FileRow';
import { ArchiveFileGroup } from '../../add-purchase/FileSlotTabContent/ArchiveFileGroup';
import { FullDropZone } from '../ExistingEditSlotContent/FullDropZone';
import { useContainerDragState } from '../ExistingEditSlotContent/useContainerDragState';

type Slots = ReturnType<typeof useEditFileSlots>;
type OnSetThumbnail = (file: File, previewUrl: string, entryName?: string) => void;

export function NewVariantBody({
  slot,
  onAdd,
  onRemove,
  zipContents,
  collapsedZips,
  onZipToggle,
  onSetThumbnail
}: {
  slot: Slots['newVariantSlots'][0];
  onAdd: Slots['addFilesToNewVariant'];
  onRemove: Slots['removeFileFromNewVariant'];
  zipContents?: Map<string, ZipEntryInfo[]>;
  collapsedZips?: Set<string>;
  onZipToggle?: (key: string) => void;
  onSetThumbnail: OnSetThumbnail;
}) {
  const { isDraggingOver, handlers } = useContainerDragState((files) => onAdd(slot.id, files));

  // useAutoThumbnail が期待する FileSlot 形にアダプト
  const slotAdapter = useMemo<FileSlot>(
    () => ({
      id: slot.id,
      type: 'variant',
      files: slot.files,
      label: slot.label,
      contentTypeId: slot.contentTypeId,
      thumbnailFile: slot.thumbnailFile,
      thumbnailPreview: slot.thumbnailPreview,
      thumbnailEntryName: slot.thumbnailEntryName,
      isThumbnailManual: slot.isThumbnailManual
    }),
    [slot]
  );
  const slotArr = useMemo(() => [slotAdapter], [slotAdapter]);
  const { previewUrls } = usePreviewUrls(slotArr);
  useAutoThumbnail({
    slot: slotAdapter,
    previewUrls,
    zipContents: zipContents ?? new Map(),
    onSetThumbnail
  });

  const thumbnailFile = slot.thumbnailFile ?? null;

  if (slot.files.length === 0) {
    return (
      <div className='flex-1 min-h-0 overflow-y-auto'>
        <FullDropZone slotId={slot.id} onDrop={onAdd} />
      </div>
    );
  }

  return (
    <div className='flex-1 min-h-0 overflow-y-auto' {...handlers}>
      <div className={cn('py-1 divide-y divide-border/30', isDraggingOver && 'opacity-50')}>
        {slot.files.map((f, i) => {
          if (isEntryContainerFile(f.name)) {
            const key = `${slot.id}_${f.name}_${f.size}`;
            return (
              <ArchiveFileGroup
                key={key}
                file={f}
                slotId={slot.id}
                fileIndex={i}
                archiveKey={key}
                entries={zipContents?.get(key) ?? []}
                collapsedZips={collapsedZips ?? new Set()}
                thumbnailFile={thumbnailFile}
                thumbnailEntryName={slot.thumbnailEntryName}
                onSetThumbnail={onSetThumbnail}
                onRemoveFile={onRemove}
                onZipToggle={onZipToggle ?? (() => {})}
              />
            );
          }
          const key = `${slot.id}_${f.name}_${f.size}`;
          return (
            <FileRow
              key={key}
              file={f}
              slotId={slot.id}
              fileIndex={i}
              previewUrl={previewUrls.get(key)}
              isThumbnail={thumbnailFile === f && !slot.thumbnailEntryName}
              hasThumbnail={!!thumbnailFile}
              onSetThumbnail={onSetThumbnail}
              onRemoveFile={onRemove}
            />
          );
        })}
      </div>
    </div>
  );
}
