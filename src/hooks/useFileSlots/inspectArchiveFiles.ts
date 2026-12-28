import { isImageFile, isReadableArchive, getZipEntryNames } from '../../utils/fileUtils';

export interface ArchiveInspectionResult {
  archiveStates: Map<File, boolean>; // hasNonImages ごとのファイル記録
  mangaCgNonImageError: boolean; // manga/cg で非画像を含むアーカイブが検出された
}

/**
 * ドロップされたファイル群から読み込み可能なアーカイブを検査し、
 * 各アーカイブが非画像を含むかを記録する。
 * manga/cg の場合は非画像を含むアーカイブをエラー扱いにする。
 */
export async function inspectArchiveFiles(
  files: File[],
  effectiveContentTypeId: string
): Promise<ArchiveInspectionResult> {
  const archiveStates = new Map<File, boolean>();
  let mangaCgNonImageError = false;
  const isMangaCg = ['manga', 'cg'].includes(effectiveContentTypeId);

  for (const file of files) {
    if (!isReadableArchive(file.name)) continue;
    try {
      const entries = await getZipEntryNames(file);
      const hasNonImages = entries.some((n) => !isImageFile(n));
      archiveStates.set(file, hasNonImages);
      if (isMangaCg && hasNonImages) {
        mangaCgNonImageError = true;
        break;
      }
    } catch {
      // 読み込み失敗時はスキップ（バリデーション不可として通過）
    }
  }

  return { archiveStates, mangaCgNonImageError };
}
