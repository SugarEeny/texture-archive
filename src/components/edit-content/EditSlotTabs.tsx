import type { useEditFileSlots } from '../../hooks/useEditFileSlots';
import type { ArchiveEntry } from '../../types/ui';
import { ExistingEditSlotContent } from './ExistingEditSlotContent';
import { EditSlotFooter } from './EditSlotFooter';
import { NewVariantBody } from './EditSlotTabs/NewVariantBody';
import { resolveFileListTarget } from './EditSlotTabs/resolveFileListTarget';
import { useNewFileZipContents } from './EditSlotTabs/useNewFileZipContents';
import type { ArticleTabProps } from '../add-purchase/FileSlotTabs';

const noop = () => {};

type Slots = ReturnType<typeof useEditFileSlots>;

interface EditSlotTabsProps {
  slots: Slots;
  archiveEntriesPerSlot?: Record<string, Map<number, ArchiveEntry[]>>;
  selectedSlotId?: string;
  mainContentId?: number;
  /** メインコンテンツの contentTypeId（'image' / 'video' タイプの一覧ボタン表示判定に使用） */
  mainContentTypeId?: string;
  mainThumbnailEntryName?: string;
  mainHasThumbnail?: boolean;
  /** メイン側のサムネイルのプレビュー URL（手元のエントリを選んだ記憶が今も有効かの照合に使う） */
  mainThumbnailPreview?: string;
  onSetThumbnailFromPage?: (
    slotId: string,
    page: number,
    preview: string,
    entryName: string
  ) => void;
  onSetThumbnailFromFrame?: (
    slotId: string,
    fileIndex: number,
    ms: number,
    preview: string
  ) => void;
  onSetThumbnailFromFile?: (slotId: string, file: File, preview: string) => void;
  /** 記事タブ。active の間は中身を body（挿入元）に差し替える。ファイル・keep の state は外に残す。タブ行は Shell 側 */
  articleTab?: Pick<ArticleTabProps, 'active' | 'body'>;
  /** フッターの一覧ボタンから開く。無ければボタンを出さない（モーダルは Shell の単一ホストが描く） */
  onOpenFileList?: () => void;
}

export function EditSlotTabs({
  slots,
  archiveEntriesPerSlot,
  selectedSlotId,
  mainContentId,
  mainContentTypeId,
  mainThumbnailEntryName,
  mainHasThumbnail,
  onSetThumbnailFromPage,
  articleTab,
  onOpenFileList
}: EditSlotTabsProps) {
  const {
    existingSlots,
    newVariantSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    deletedEntriesPerSlot = {}
  } = slots;

  const {
    zipContents: newZipContents,
    collapsedZips: newCollapsedZips,
    setCollapsedZips: setNewCollapsedZips
  } = useNewFileZipContents(existingSlots, newFilesPerSlot, newVariantSlots);

  // タブ行は Shell の全幅の行。選択は外（selectedSlotId）が持つ
  const target = resolveFileListTarget(slots, selectedSlotId, {
    mainContentId,
    mainContentTypeId,
    mainThumbnailEntryName,
    mainHasThumbnail
  });
  const { slotId: safeId, activeExisting, activeNew, view } = target;

  const isFileModified = (id: string) => {
    const s = existingSlots.find((ex) => ex.id === id);
    if (!s) return false;
    return (
      s.markedForDeletion ||
      (newFilesPerSlot[id]?.length ?? 0) > 0 ||
      (deletedExistingFilesPerSlot[id]?.size ?? 0) > 0
    );
  };

  const showSlot = !articleTab?.active;

  return (
    <div className='border border-border rounded-xl overflow-hidden bg-card flex flex-col flex-1 min-h-0'>
      {articleTab?.active && (
        <div className='flex flex-col flex-1 min-h-0 overflow-y-auto p-3'>{articleTab.body}</div>
      )}

      {/* コンテンツ */}
      {showSlot && activeExisting && (
        <ExistingEditSlotContent
          slot={activeExisting}
          newFiles={newFilesPerSlot[safeId] ?? []}
          deletedFileIndices={deletedExistingFilesPerSlot[safeId] ?? new Set()}
          deletedEntriesPerFile={deletedEntriesPerSlot[safeId]}
          archiveEntriesMap={archiveEntriesPerSlot?.[safeId]}
          newZipContents={newZipContents}
          onDeleteExistingFile={slots.deleteExistingFile}
          onRestoreExistingFile={slots.restoreExistingFile}
          onDeleteExistingEntry={slots.deleteExistingEntry}
          onRestoreExistingEntry={slots.restoreExistingEntry}
          onAddFiles={slots.addFilesToExistingSlot}
          onRemoveNewFile={slots.removeNewFileFromExistingSlot}
          thumbnailContentId={view.thumbnailContentId}
          thumbnailEntryName={view.thumbnailEntryName}
          hasThumbnail={view.hasThumbnail}
          onSetThumbnailFromPage={onSetThumbnailFromPage}
          slotContentTypeId={view.slotContentTypeId}
        />
      )}
      {showSlot && activeNew && (
        <NewVariantBody
          slot={activeNew}
          onAdd={slots.addFilesToNewVariant}
          onRemove={slots.removeFileFromNewVariant}
          zipContents={newZipContents}
          collapsedZips={newCollapsedZips}
          onZipToggle={(key) =>
            setNewCollapsedZips((prev) => {
              const next = new Set(prev);
              if (next.has(key)) next.delete(key);
              else next.add(key);
              return next;
            })
          }
          onSetThumbnail={(file, preview, entryName) =>
            slots.setNewVariantThumbnail?.(activeNew.id, file, preview, entryName)
          }
        />
      )}

      {/* フッター */}
      {showSlot && (activeExisting || activeNew) && (
        <EditSlotFooter
          existingFileCount={
            activeExisting
              ? activeExisting.files.length - (deletedExistingFilesPerSlot[safeId]?.size ?? 0)
              : 0
          }
          newFiles={activeExisting ? (newFilesPerSlot[safeId] ?? []) : (activeNew?.files ?? [])}
          hasChanges={activeExisting ? isFileModified(safeId) : true}
          onReset={() =>
            activeExisting
              ? slots.resetExistingSlotChanges(safeId)
              : slots.removeNewVariantSlot(safeId)
          }
          onOpenModal={onOpenFileList ?? noop}
          showFileListButton={!!onOpenFileList}
        />
      )}
    </div>
  );
}
