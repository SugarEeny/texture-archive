// 取り込みダイアログの素材（要約ベース）を、作品ファイルの詳細（ファイル名入り）で作り直す純関数。
// 要約にはファイル名が無く、1 枚目が psd / clip かどうかを判断できないため、詳細が取れたら差し替える。

import type { CollectedFilesDetail } from '../../../server/helpers/inbox/collectedDtoTypes';
import { buildCollectedDialogFileSets } from './collectedFilesChoice';
import { imagesPreviewUrlOf } from './collectedFilesImport';
import type { CollectedExtraction } from './toExtractedMetadata';

/**
 * 束の一覧を詳細から作り直す。既定のサムネイル（拡張のサムネイルが無くて束の先頭を使っていた分）も
 * 表示できる画像の先頭で決め直す（無ければ既定なし）。束を扱わないページ（fileSets 無し）はそのまま
 */
export function withCollectedFilesDetail(
  extraction: CollectedExtraction,
  detail: CollectedFilesDetail
): CollectedExtraction {
  const { context, metadata } = extraction;
  if (!context.fileSets) return extraction;
  const fileSets = buildCollectedDialogFileSets(context.collectedId, detail.groups);
  const wasDefault =
    metadata.thumbnailUrl !== undefined &&
    metadata.thumbnailUrl === imagesPreviewUrlOf(context.fileSets);
  const nextMetadata = wasDefault
    ? { ...metadata, thumbnailUrl: imagesPreviewUrlOf(fileSets) ?? undefined }
    : metadata;
  return { metadata: nextMetadata, context: { ...context, fileSets } };
}
