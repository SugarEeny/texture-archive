import path from 'path';
import { isArchiveFile, inspectArchive } from './archiveEntries';
import { checkArchiveLimits } from './archiveLimits';
import { isImageFileName } from './storage';
import { isRenderedImageFileName } from './renderedImage/renderedImageKinds';

const IMAGE_CONTENT_TYPES = new Set(['manga', 'cg', 'image']);

const AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'aac', 'ogg', 'wma', 'm4a', 'opus']);
export const ALLOWED_EXTENSIONS: Record<string, Set<string>> = {
  voice: AUDIO_EXTS,
  audio: AUDIO_EXTS,
  video: new Set(['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'flv', 'm4v']),
  novel: new Set(['epub', 'txt', 'zip']),
  // 記事はファイルを持たない作品形式。空 Set で 1 件でも来たら全て拒否する
  article: new Set()
};

function getExtension(fileName: string): string {
  return (fileName.split('.').pop() ?? '').toLowerCase();
}

export function validateFileExtensions(
  fileNames: string[],
  contentTypeId: string | undefined
): string | null {
  const allowed = ALLOWED_EXTENSIONS[contentTypeId ?? ''];
  if (!allowed) return null;

  const invalid = fileNames.filter((f) => !allowed.has(getExtension(f)));
  if (invalid.length === 0) return null;

  const names = invalid.slice(0, 3).join(', ');
  if (allowed.size === 0) return `${contentTypeId}形式はファイルを持てません: ${names}`;
  const exts = [...allowed].join(', ');
  return `${contentTypeId}形式に非対応のファイルが含まれています: ${names}（対応拡張子: ${exts}）`;
}

export function isImageContentType(contentTypeId: string | undefined): boolean {
  return IMAGE_CONTENT_TYPES.has(contentTypeId ?? '');
}

export async function validateSlotFiles(
  slotDir: string,
  fileNames: string[],
  contentTypeId: string | undefined,
  /** 編集で残す既存ファイル名（削除予定は含めない）。書庫の数だけ合算して数える */
  keptFileNames: string[] = []
): Promise<string | null> {
  const keptArchiveCount = keptFileNames.filter((f) => isArchiveFile(f)).length;
  if (!isImageContentType(contentTypeId)) {
    // 書庫を複数持てるのは「その他ファイル」だけ。形式が確定していない時は弾かない
    if (contentTypeId && contentTypeId !== 'files') {
      const archiveCount = keptArchiveCount + fileNames.filter((f) => isArchiveFile(f)).length;
      if (archiveCount > 1) {
        return `${contentTypeId}形式のスロットにアーカイブファイルは1つのみ登録できます（${archiveCount}個検出）`;
      }
    }
    return validateFileExtensions(fileNames, contentTypeId);
  }

  // PDF 単体は画像系作品形式で許可（1スロット1PDF・混在不可）
  const pdfFiles = fileNames.filter((f) => f.toLowerCase().endsWith('.pdf'));
  if (pdfFiles.length > 0) {
    if (pdfFiles.length > 1) {
      return 'PDFファイルは1スロットに1つのみ登録できます';
    }
    if (fileNames.length > 1) {
      return 'PDFと他のファイルを同一スロットに混在させることはできません';
    }
    return null;
  }

  const archiveFiles = fileNames.filter((f) => isArchiveFile(f));
  const imageFiles = fileNames.filter((f) => isImageFileName(f));
  const renderedImageFiles = fileNames.filter((f) => isRenderedImageFileName(f));

  // psd/clip（サーバー描画が要る画像）は作品形式 image のページとしてのみ許可する
  // （manga/cg は cbz 化するため、cbz に入れられない psd/clip を受け付けない）
  if (contentTypeId !== 'image' && renderedImageFiles.length > 0) {
    return `${contentTypeId}形式にはpsd/clipファイルを登録できません（image形式のみ対応）`;
  }

  const totalArchiveCount = keptArchiveCount + archiveFiles.length;
  if (totalArchiveCount > 1) {
    return `画像・漫画・CG形式のスロットにアーカイブファイルは1つのみ登録できます（${totalArchiveCount}個検出）`;
  }
  if (archiveFiles.length > 0 && imageFiles.length > 0) {
    return 'アーカイブファイルと画像ファイルを同一スロットに混在させることはできません';
  }
  if (archiveFiles.length > 0 && renderedImageFiles.length > 0) {
    return 'アーカイブファイルとpsd/clipファイルを同一スロットに混在させることはできません';
  }

  for (const archiveFile of archiveFiles) {
    const inspection = await inspectArchive(path.join(slotDir, archiveFile));
    const entries = inspection?.entries ?? [];
    if (!inspection || entries.length === 0) {
      return `アーカイブファイルが空です: ${archiveFile}`;
    }
    const limitError = checkArchiveLimits(inspection.stats, archiveFile);
    if (limitError) return limitError;
    const nonImageEntries = entries.filter((e) => !isImageFileName(e.name));
    if (nonImageEntries.length > 0) {
      const names = nonImageEntries
        .slice(0, 3)
        .map((e) => e.name)
        .join(', ');
      return `アーカイブに画像以外のファイルが含まれています: ${names}`;
    }
  }

  return null;
}
