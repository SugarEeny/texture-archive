import { EditSlotModalHost } from './EditSlotTabs/EditSlotModalHost';
import { resolveFileListTarget } from './EditSlotTabs/resolveFileListTarget';
import { useLocalEntryThumbnail } from './EditSlotTabs/useLocalEntryThumbnail';
import { useNewFileZipContents } from './EditSlotTabs/useNewFileZipContents';
import type { EditShellSlotTabsProps } from './buildEditShellSlotTabsProps';

interface Props {
  /** 開いているスロット。null なら描かない（常にマウントして、手元のエントリの記憶を閉じても保つ） */
  slotId: string | null;
  tabs: EditShellSlotTabsProps;
  onClose: () => void;
}

/** 編集ページのファイル一覧モーダルの単一ホスト。Shell の Dialogs に 1 つだけ置く */
export function EditFileListModalHost({ slotId, tabs, onClose }: Props) {
  const { slots, archiveEntriesPerSlot, mainContentId, mainContentTypeId } = tabs;
  const { existingSlots, newVariantSlots, newFilesPerSlot } = slots;
  const localEntry = useLocalEntryThumbnail();
  const { zipContents } = useNewFileZipContents(existingSlots, newFilesPerSlot, newVariantSlots);

  if (slotId === null) return null;
  const { view } = resolveFileListTarget(slots, slotId, {
    mainContentId,
    mainContentTypeId,
    mainThumbnailEntryName: tabs.mainThumbnailEntryName,
    mainHasThumbnail: tabs.mainHasThumbnail
  });
  const currentPreview =
    slotId === 'main'
      ? tabs.mainThumbnailPreview
      : existingSlots.find((s) => s.id === slotId)?.thumbnailPreview;

  return (
    <EditSlotModalHost
      slotId={slotId}
      existingSlots={existingSlots}
      newVariantSlots={newVariantSlots}
      newFilesPerSlot={newFilesPerSlot}
      newZipContents={zipContents}
      archiveEntriesPerSlot={archiveEntriesPerSlot}
      mainContentId={mainContentId}
      mainContentTypeId={mainContentTypeId}
      thumbnailEntryName={view.thumbnailEntryName}
      onSetThumbnailFromPage={tabs.onSetThumbnailFromPage}
      onSetThumbnail={
        slots.setNewVariantThumbnail
          ? (sid, file, preview, entryName) =>
              slots.setNewVariantThumbnail!(sid, file, preview, entryName)
          : undefined
      }
      localThumbnailEntryName={localEntry.nameFor(slotId, currentPreview)}
      onSetThumbnailFromFile={(sid, file, preview, entryName) => {
        localEntry.remember(sid, preview, entryName);
        tabs.onSetThumbnailFromFile?.(sid, file, preview);
      }}
      onSetThumbnailFromFrame={tabs.onSetThumbnailFromFrame}
      onClose={onClose}
    />
  );
}
