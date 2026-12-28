import { matchesCurrent, type CurrentKey } from './currentMatch';
import type { CurrentThumbnail, PickerRow } from './pickerTypes';

function keyOfRow(row: PickerRow): CurrentKey | null {
  switch (row.kind) {
    case 'local-file':
      return { by: 'file', file: row.file };
    case 'local-entry':
      return { by: 'entryName', entryName: row.entry.name, side: 'local' };
    case 'server-page':
      return { by: 'entryName', entryName: row.entryName, side: 'server' };
    case 'server-video':
      return { by: 'frame', fileIndex: row.fileIndex };
    default:
      return null;
  }
}

/** 行が「いま設定されているサムネイル」か（resolveThumbnailChoice.isCurrent と同じ規則 = matchesCurrent） */
export function isCurrentRow(row: PickerRow, current?: CurrentThumbnail): boolean {
  return matchesCurrent(keyOfRow(row), current);
}
