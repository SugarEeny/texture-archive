import { isImageFile } from '../../../utils/fileUtils';
import { isPdfBackedDetail } from '../../../utils/pdfContent';
import { isVideoContentType } from '../../../utils/contentTypeGroups';
import type { ExistingEditSlot } from '../../../hooks/useEditFileSlots/types';

export interface ActiveSlotMainProps {
  mainContentId?: number;
  mainContentTypeId?: string;
  mainThumbnailEntryName?: string;
  mainHasThumbnail?: boolean;
}

/**
 * アクティブな既存スロットの表示用情報（サムネ解決・モーダルボタン表示判定）を導出する。
 * existing-main はメイン側 props、existing-variant はスロット自身のフィールドを参照する。
 */
export function resolveActiveSlotView(
  activeExisting: ExistingEditSlot | undefined,
  main: ActiveSlotMainProps
) {
  const isMain = activeExisting?.kind === 'existing-main';

  const thumbnailContentId = isMain ? main.mainContentId : (activeExisting?.contentId ?? undefined);
  const thumbnailEntryName = isMain
    ? main.mainThumbnailEntryName
    : activeExisting?.thumbnailEntryName;
  const hasThumbnail = isMain
    ? (main.mainHasThumbnail ?? false)
    : !!activeExisting?.thumbnailPreview;

  const slotContentTypeId = isMain ? main.mainContentTypeId : activeExisting?.contentTypeId;

  // 既存アーカイブがあるか（manga/cg 向けモーダルボタン表示判定）
  const hasExistingArchive = !!(
    activeExisting &&
    activeExisting.files.some((f) => {
      const n = f.fileName ?? '';
      return /\.(cbz|zip)$/i.test(n);
    })
  );

  // image タイプ: 個別画像ファイルがあるか（モーダルボタン表示判定）
  const hasExistingImagePages = !!(
    activeExisting &&
    slotContentTypeId === 'image' &&
    activeExisting.files.some((f) => isImageFile(f.fileName ?? ''))
  );

  // PDF: 単一 .pdf ファイルがあるか（モーダルボタン表示判定）
  const hasExistingPdf = !!(activeExisting && isPdfBackedDetail(activeExisting.files));

  // video タイプ: サーバ側ファイルがあるか（動画フレームピッカー表示判定）
  const hasExistingVideo = !!(
    activeExisting &&
    isVideoContentType(slotContentTypeId) &&
    activeExisting.files.length > 0
  );

  return {
    thumbnailContentId,
    thumbnailEntryName,
    hasThumbnail,
    slotContentTypeId,
    hasExistingArchive,
    hasExistingImagePages,
    hasExistingPdf,
    hasExistingVideo
  };
}
