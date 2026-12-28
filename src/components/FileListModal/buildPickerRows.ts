import {
  isAudioFile,
  isEntryContainerFile,
  isImageFile,
  isPreviewableEntry,
  isVideoFile
} from '../../utils/fileUtils';
import { includesMatch } from '../../utils/kanaMatch';
import type { LocalMediaKind, PickerArchiveRow, PickerRow, PickerSource } from './pickerTypes';

const byName = (a: PickerRow, b: PickerRow) =>
  a.name.localeCompare(b.name, 'ja', { numeric: true });

const sorted = (rows: PickerRow[]) => [...rows].sort(byName);

/** zipContents の鍵（既存どおり） */
export const localArchiveContentKey = (slotId: string, file: File) =>
  `${slotId}_${file.name}_${file.size}`;

function mediaKindOf(name: string): LocalMediaKind {
  if (isImageFile(name)) return 'image';
  if (isVideoFile(name)) return 'video';
  if (isAudioFile(name)) return 'audio';
  return 'other';
}

function localFileRow(source: PickerSource, file: File): PickerRow {
  const contentKey = localArchiveContentKey(source.slotId, file);
  if (isEntryContainerFile(file.name)) {
    return {
      kind: 'local-archive',
      key: `la:${contentKey}`,
      name: file.name,
      size: file.size,
      pickable: false,
      file,
      entryCount: source.zipContents.get(contentKey)?.length ?? null
    };
  }
  const media = mediaKindOf(file.name);
  return {
    kind: 'local-file',
    key: `lf:${contentKey}`,
    name: file.name,
    size: file.size,
    pickable: media !== 'other',
    file,
    media
  };
}

function topLevelRows(source: PickerSource): PickerRow[] {
  const archives: PickerRow[] = (source.serverArchives ?? []).map((archive) => ({
    kind: 'server-archive',
    key: `sa:${archive.contentId}`,
    name: archive.fileName,
    size: null,
    pickable: false,
    archive,
    entryCount: archive.entries.length
  }));
  const videos: PickerRow[] = (source.serverVideos?.files ?? []).map((file) => ({
    kind: 'server-video',
    key: `sv:${source.serverVideos!.contentId}:${file.fileIndex}`,
    name: file.fileName ?? `ファイル ${file.fileIndex + 1}`,
    size: file.fileSize,
    pickable: true,
    contentId: source.serverVideos!.contentId,
    fileIndex: file.fileIndex,
    file
  }));
  const locals = source.localFiles.map((f) => localFileRow(source, f));
  return [...sorted([...archives, ...videos]), ...sorted(locals)];
}

function containerRows(source: PickerSource, containerKey: string): PickerRow[] {
  const top = topLevelRows(source);
  const container = top.find((r) => r.key === containerKey);
  if (container?.kind === 'local-archive') {
    const entries = source.zipContents.get(localArchiveContentKey(source.slotId, container.file));
    return sorted(
      (entries ?? []).map((entry) => ({
        kind: 'local-entry' as const,
        key: `le:${container.key}:${entry.name}`,
        name: entry.name,
        size: entry.pdfPage != null ? null : entry.size,
        pickable: isPreviewableEntry(entry),
        archiveFile: container.file,
        entry
      }))
    );
  }
  if (container?.kind === 'server-archive') {
    return sorted(
      container.archive.entries.map((e) => ({
        kind: 'server-page' as const,
        key: `sp:${container.archive.contentId}:${e.page}`,
        name: e.name,
        size: e.size > 0 ? e.size : null,
        pickable: true,
        contentId: container.archive.contentId,
        page: e.page,
        entryName: e.name
      }))
    );
  }
  return [];
}

/**
 * 一覧に出す行。containerKey が null なら最上位（サーバーが先・手元が後、各自然順）、
 * 書庫の行の key ならその中身。query は名前の部分一致（かなを区別しない）
 */
export function buildPickerRows(
  source: PickerSource,
  containerKey: string | null,
  query: string
): PickerRow[] {
  const rows = containerKey == null ? topLevelRows(source) : containerRows(source, containerKey);
  const q = query.trim();
  return q ? rows.filter((r) => includesMatch(r.name, q)) : rows;
}

/** 最上位に書庫が 1 つだけで他に行が無いとき、その書庫の key（最初から中に入って開く）。無ければ null */
export function initialContainerKey(source: PickerSource): string | null {
  const rows = topLevelRows(source);
  return rows.length === 1 && isArchiveRow(rows[0]) ? rows[0].key : null;
}

export function isArchiveRow(row: PickerRow): row is PickerArchiveRow {
  return row.kind === 'local-archive' || row.kind === 'server-archive';
}
