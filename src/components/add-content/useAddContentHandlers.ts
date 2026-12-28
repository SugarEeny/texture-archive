import { useCallback, useState } from 'react';
import type { FileSlot } from '../../utils/fileUtils';

interface FilesShape {
  fileSlots: FileSlot[];
  selectedSlotId: string;
  updateSlot: (id: string, changes: Partial<FileSlot>) => void;
  removeFile: (slotId: string, index: number) => void;
  clearSlotFiles: (slotId: string) => void;
}

/**
 * 3種の追加ページ (Purchase/Subscription/SocialMedia) で共通する
 * Thumbnail/Preview/Remove コールバック群を生成するフック。
 * サムネイル状態は FileSlot に保持されるため、ページレベルの状態不要。
 */
export function useAddContentHandlers(files: FilesShape) {
  const [activePreviewUrl, setActivePreviewUrl] = useState('');

  const handlePreviewFile = useCallback((_file: File, previewUrl: string) => {
    setActivePreviewUrl(previewUrl);
  }, []);

  /** カードから直接設定: isThumbnailManual = true（上書き許可マーク付き）*/
  const handleSetThumbnailFromCard = useCallback(
    (file: File, preview: string) => {
      files.updateSlot(files.selectedSlotId, {
        thumbnailFile: file,
        thumbnailPreview: preview,
        thumbnailEntryName: undefined,
        isThumbnailManual: true
      });
      setActivePreviewUrl('');
    },
    [files]
  );

  const handleClearSlot = useCallback(
    (slotId: string) => {
      // useFileSlots.clearSlotFiles はサムネもクリアする
      files.clearSlotFiles(slotId);
      setActivePreviewUrl('');
    },
    [files]
  );

  const handleClearThumbnail = useCallback(() => {
    files.updateSlot(files.selectedSlotId, {
      thumbnailFile: null,
      thumbnailPreview: '',
      thumbnailEntryName: undefined,
      isThumbnailManual: false
    });
    setActivePreviewUrl('');
  }, [files]);

  const handleRemoveFile = useCallback(
    (slotId: string, fileIndex: number) => {
      // サムネクリアは useFileSlots.removeFile が担当（slot.thumbnailFile 比較）
      files.removeFile(slotId, fileIndex);
    },
    [files]
  );

  return {
    activePreviewUrl,
    handlePreviewFile,
    handleSetThumbnailFromCard,
    handleClearSlot,
    handleClearThumbnail,
    handleRemoveFile
  };
}
