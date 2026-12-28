import { MasterData } from '../../services/api';
import { isImageFile, isArchiveFile, classifyFile } from '../../utils/fileUtils';

export type DropValidationResult =
  { ok: true; files: File[]; warning?: string } | { ok: false; error: string };

const countArchives = (files: Array<{ name: string }>) =>
  files.filter((f) => isArchiveFile(f.name)).length;

// DB の既存ファイル（{ name }）と実 File の両方を受け入れられるよう slot を汎用型にする
export function validateFileDrop(
  slot: { files: Array<{ name: string }> },
  inputFiles: File[],
  effectiveContentTypeId: string,
  masterData: MasterData | null
): DropValidationResult {
  const existingNames = new Set(slot.files.map((f) => f.name));
  const duplicates = inputFiles.filter((f) => existingNames.has(f.name));
  const filesArray =
    duplicates.length > 0 ? inputFiles.filter((f) => !existingNames.has(f.name)) : inputFiles;
  let warning: string | undefined;

  if (duplicates.length > 0) {
    if (filesArray.length === 0)
      return { ok: false, error: '選択されたファイルは既に追加されています' };
    warning = `${duplicates.length}件のファイルは既に追加済みのためスキップされました`;
  }

  // slot.files は { name } 型、filesArray は File[]（両方 .name を持つ）
  const isPdfFile = (f: { name: string }) => f.name.toLowerCase().endsWith('.pdf');
  const droppedPdfs = filesArray.filter(isPdfFile);

  // PDF は 1スロット1ファイル・混在禁止
  if (droppedPdfs.length > 0) {
    if (droppedPdfs.length > 1 || filesArray.length > 1) {
      return { ok: false, error: 'PDFファイルは1つのみ、単独で追加できます' };
    }
    if (slot.files.length > 0) {
      return { ok: false, error: '既にファイルがあるスロットにPDFを追加できません' };
    }
  }
  if (slot.files.some(isPdfFile) && filesArray.length > 0) {
    return { ok: false, error: 'PDFスロットに他のファイルを追加できません' };
  }

  const isArchiveContentType = ['manga', 'cg'].includes(effectiveContentTypeId);
  const droppedHasArchive = filesArray.some((f) => isArchiveFile(f.name));

  if (isArchiveContentType) {
    if (slot.files.length > 0 && slot.files.some((f) => isArchiveFile(f.name))) {
      return { ok: false, error: 'アーカイブファイルが既にセットされています。追加はできません' };
    }
    if (droppedHasArchive) {
      if (slot.files.length > 0)
        return { ok: false, error: '既にファイルがあるスロットにアーカイブを追加できません' };
      if (filesArray.length > 1)
        return { ok: false, error: 'アーカイブファイルは1つだけ追加できます' };
    }
    if (slot.files.length > 0 && slot.files.some((f) => isImageFile(f.name))) {
      if (droppedHasArchive)
        return {
          ok: false,
          error: '画像が既にセットされているスロットにアーカイブは追加できません'
        };
      if (filesArray.some((f) => !isImageFile(f.name)))
        return { ok: false, error: '画像のみ追加できます' };
    }
  }

  // 書庫を複数持てるのは「その他ファイル」だけ（manga/cg は上で個別に弾いている）。
  // 未選択の間は通し、形式が決まった時点で警告する（purchase ページの切り替え時警告）
  if (effectiveContentTypeId && effectiveContentTypeId !== 'files' && !isArchiveContentType) {
    if (countArchives(slot.files) + countArchives(filesArray) > 1) {
      return { ok: false, error: 'アーカイブファイルは1つだけ追加できます' };
    }
  }

  // contentType 未選択時でも、manga/cg 限定のアーカイブ形式（cbz 等）は複数追加不可
  if (!effectiveContentTypeId && masterData && droppedHasArchive) {
    const existingArchiveCount = slot.files.filter((f) => isArchiveFile(f.name)).length;
    const newArchives = filesArray.filter((f) => isArchiveFile(f.name));
    if (existingArchiveCount + newArchives.length > 1) {
      const ARCHIVE_CONSTRAINED = ['manga', 'cg'];
      const allOnlyMangaCg = newArchives.every((f) => {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
        const assignedTypes = masterData.archiveTypeAssignments
          .filter((a) => a.archiveTypeId === ext)
          .map((a) => a.contentTypeId);
        return (
          assignedTypes.length > 0 && assignedTypes.every((t) => ARCHIVE_CONSTRAINED.includes(t))
        );
      });
      if (allOnlyMangaCg) return { ok: false, error: 'アーカイブファイルは1つだけ追加できます' };
    }
  }

  if (effectiveContentTypeId && masterData) {
    const assignments = masterData.archiveTypeAssignments.filter(
      (a) => a.contentTypeId === effectiveContentTypeId
    );
    const assignedIds = assignments.map((a) => a.archiveTypeId);
    if (assignedIds.length > 0 && !assignedIds.includes('as-is')) {
      const acceptedExts = assignedIds.map((id) => `.${id}`);
      if (filesArray.some((f) => !acceptedExts.some((ext) => f.name.toLowerCase().endsWith(ext)))) {
        return {
          ok: false,
          error: `この作品形式では ${acceptedExts.join(', ')} ファイルのみ追加できます`
        };
      }
    }
  }

  if (!isArchiveContentType) {
    const firstNewType = classifyFile(filesArray[0]);
    if (filesArray.some((f) => classifyFile(f) !== firstNewType)) {
      return { ok: false, error: '種類の異なるファイルを同時に追加することはできません' };
    }
    if (slot.files.length > 0) {
      const existingType = classifyFile(slot.files[0]);
      if (existingType !== firstNewType) {
        return {
          ok: false,
          error: `このスロットには${existingType === 'other' ? '他の形式' : existingType}以外のファイルを追加できません`
        };
      }
    }
  }

  return { ok: true, files: filesArray, warning };
}
