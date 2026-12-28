import type { ContentDetailFile } from '../types/ui';
import { fileDisplayName } from './fileDisplayName';

/** ファイル表示名。元の名前 → 保存名 → 「ファイル N」(1始まり)。 */
export function videoFileLabel(file: ContentDetailFile, index: number): string {
  return fileDisplayName(file) ?? `ファイル ${index + 1}`;
}
