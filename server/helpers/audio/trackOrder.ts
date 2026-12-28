import type { AudioFileTags } from './audioTags';

export interface TaggedFile {
  /** ディレクトリ内のファイル名 */
  name: string;
  tags: AudioFileTags | null;
}

/**
 * トラック番号順に並べ替えた配列を返す。並べ替えを適用できない場合は null
 * （呼び出し側は従来のファイル名自然順を維持する）。
 */
/** ディスク番号は単一ディスクだと省略されるため 1 とみなす */
const discOf = (f: TaggedFile) => f.tags?.discNo ?? 1;

export function sortByTrackOrder(files: TaggedFile[]): TaggedFile[] | null {
  if (files.some((f) => f.tags?.trackNo == null)) return null;
  const keys = new Set(files.map((f) => `${discOf(f)}:${f.tags?.trackNo}`));
  if (keys.size !== files.length) return null;
  return [...files].sort(
    (a, b) => discOf(a) - discOf(b) || (a.tags?.trackNo ?? 0) - (b.tags?.trackNo ?? 0)
  );
}
