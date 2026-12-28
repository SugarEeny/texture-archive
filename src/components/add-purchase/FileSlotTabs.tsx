import { useCallback, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import type { useFileSlots } from '../../hooks/useFileSlots';
import { FileSlotTabContent } from './FileSlotTabContent';
import { FileSlotFooter } from './FileSlotFooter';
import type { useAddFileListModal } from '../add-content/useAddFileListModal';

/** 記事タブ（案 C）。active の間は左列の本文を body（挿入元）に差し替える（差し替えは ContentPreviewAndFiles）。モーダル等の state は外に残す */
export interface ArticleTabProps {
  count: number;
  active: boolean;
  onSelect: () => void;
  /** スロットのタブを押したとき（記事タブを閉じる） */
  onLeave: () => void;
  body: ReactNode;
}

interface Props {
  files: ReturnType<typeof useFileSlots>;
  onClearFiles: (slotId: string) => void;
  onPreviewFile: (file: File, previewUrl: string) => void;
  onRemoveFile?: (slotId: string, fileIndex: number) => void;
  /** 取り込みダイアログを開き直す。メタデータが見つかっているスロットでのみボタンを出す */
  onOpenMetadata?: (slotId: string) => void;
  /** 取り込みダイアログで聞くことがあるか（メタデータ非搭載でも作品形式や必須項目で開く） */
  canOpenImportDialog?: (slotId: string) => boolean;
  /** ファイル一覧モーダルの開き口。モーダル本体は Shell の単一ホストが描く */
  fileList: Pick<ReturnType<typeof useAddFileListModal>, 'open' | 'openForSelected'>;
}

function toggleZipCollapsed(
  key: string,
  setCollapsedZips: ReturnType<typeof useFileSlots>['setCollapsedZips']
) {
  setCollapsedZips((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
}

export function FileSlotTabs({
  files,
  onClearFiles,
  onPreviewFile,
  onRemoveFile,
  onOpenMetadata,
  canOpenImportDialog,
  fileList
}: Props) {
  const activeSlot =
    files.fileSlots.find((s) => s.id === files.selectedSlotId) ?? files.fileSlots[0];
  /** スロットのサムネイル状態を更新する（自動設定）*/
  const handleSetThumbnail = useCallback(
    (file: File, previewUrl: string, entryName?: string) => {
      if (!activeSlot) return;
      files.updateSlot(activeSlot.id, {
        thumbnailFile: file,
        thumbnailPreview: previewUrl,
        thumbnailEntryName: entryName,
        isThumbnailManual: false
      });
    },
    [files, activeSlot]
  );

  return (
    <div className='flex flex-col flex-1 min-h-0 rounded-xl border border-border overflow-hidden bg-card'>
      {activeSlot?.type === 'main' &&
        (activeSlot.files.length > 0 || activeSlot.collectedFiles) && (
          <div className='flex shrink-0 items-center justify-between border-b border-border px-3 py-1.5'>
            <span className='text-xs text-muted-foreground'>ファイル</span>
            <button
              type='button'
              title='ファイルをすべて削除'
              className='flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-destructive'
              onClick={() => onClearFiles(activeSlot.id)}
            >
              <Trash2 className='size-3' />
              すべて削除
            </button>
          </div>
        )}
      {activeSlot && (
        <div className='flex flex-col flex-1 min-h-0 overflow-hidden'>
          <FileSlotTabContent
            slot={activeSlot}
            previewUrls={files.previewUrls}
            zipContents={files.zipContents}
            collapsedZips={files.collapsedZips}
            onFileDrop={files.handleFileDrop}
            onSetThumbnail={handleSetThumbnail}
            onOpenFileModal={fileList.open}
            onPreviewFile={onPreviewFile}
            onRemoveFile={onRemoveFile ?? files.removeFile}
            onZipToggle={(key) => toggleZipCollapsed(key, files.setCollapsedZips)}
            onRemoveCollected={(slotId) => files.updateSlot(slotId, { collectedFiles: undefined })}
          />
        </div>
      )}

      <FileSlotFooter
        fileSlots={files.fileSlots}
        onOpenModal={fileList.openForSelected}
        onOpenMetadata={
          activeSlot && onOpenMetadata && canOpenImportDialog?.(activeSlot.id)
            ? () => onOpenMetadata(activeSlot.id)
            : undefined
        }
      />
    </div>
  );
}
