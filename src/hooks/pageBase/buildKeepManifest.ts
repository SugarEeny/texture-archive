import type { KeepEntry } from '../../contexts/UploadQueueContext';
import { isArchiveFile } from '../../utils/fileUtils';

export interface BuildKeepManifestInput {
  mainSlotFiles: { fileIndex: number; fileName: string | null }[];
  deletedFileIndices: Set<number>;
  deletedEntriesPerFile: Map<number, Set<string>>;
  archiveEntriesMap: Map<number, Array<{ name: string }>>;
  /**
   * true にすると削除が無い場合も null を返さず全エントリを keep として返す。
   * 既存バリアントへの APPEND 操作（削除なし追加）に使用する。
   */
  forceKeepAll?: boolean;
}

/**
 * slot の keep マニフェストを構築する。
 * 削除が無い場合は null を返す（通常の全置換 finalize を使用）。
 * forceKeepAll=true のときは削除なしでも全エントリを返す（バリアント APPEND 用）。
 */
export function buildKeepManifest(p: BuildKeepManifestInput): KeepEntry[] | null {
  const hasAnyDeletion =
    p.deletedFileIndices.size > 0 || [...p.deletedEntriesPerFile.values()].some((s) => s.size > 0);
  if (!hasAnyDeletion && !p.forceKeepAll) return null;

  const result: KeepEntry[] = [];
  for (const file of p.mainSlotFiles) {
    if (p.deletedFileIndices.has(file.fileIndex)) continue;
    if (isArchiveFile(file.fileName ?? '')) {
      const entries = p.archiveEntriesMap.get(file.fileIndex) ?? [];
      const deleted = p.deletedEntriesPerFile.get(file.fileIndex) ?? new Set<string>();
      for (const entry of entries) {
        if (!deleted.has(entry.name)) {
          result.push({ fileIndex: file.fileIndex, entryName: entry.name });
        }
      }
    } else {
      result.push({ fileIndex: file.fileIndex, entryName: null });
    }
  }
  return result;
}
