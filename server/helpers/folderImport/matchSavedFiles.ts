import { isArchiveFile } from '../archiveEntries';
import { iterateCbzImageBuffers, listCbzImageSizes } from '../cbzReader';
import { isImageFileName } from '../storage';
import { hashBuffer, hashFile, type HashOptions } from './fileHash';

export interface ComparableFile {
  absolute: string;
  size: number;
}

export type SavedMatch = 'match' | 'mismatch' | 'canceled';

/** 書庫の中の画像を 1 枚ずつ読み、`hashes` を中身が同じものと 1 つずつ組にする */
async function matchInsideArchives(
  hashes: readonly string[],
  archives: readonly ComparableFile[],
  { isCanceled, onRead }: HashOptions
): Promise<SavedMatch> {
  const left = new Map<string, number>();
  for (const hash of hashes) left.set(hash, (left.get(hash) ?? 0) + 1);
  let remaining = hashes.length;
  for (const { absolute } of archives) {
    for await (const { buffer } of iterateCbzImageBuffers(absolute)) {
      if (isCanceled()) return 'canceled';
      onRead?.(buffer.length);
      const hash = hashBuffer(buffer);
      const count = left.get(hash) ?? 0;
      if (count === 0) continue;
      left.set(hash, count - 1);
      remaining -= 1;
      if (remaining === 0) return 'match';
    }
  }
  return 'mismatch';
}

/**
 * 元のファイルの中身が**全部**、作品の保存先にあるか。元ファイルを消してよいかの判断に使う。
 *
 * 比べるのは中身だけで、名前は見ない（保存するときに番号を付けることがある）。cbz にまとめた画像は
 * 中の 1 枚ずつと比べる。同じ中身のファイルが 2 つあれば、保存先にも 2 つ要る。
 * 読めないファイルがあれば throw する。
 */
export async function matchSavedFiles(
  sources: readonly ComparableFile[],
  saved: readonly ComparableFile[],
  options: HashOptions
): Promise<SavedMatch> {
  if (sources.length === 0) return 'mismatch';
  const archives = saved.filter(({ absolute }) => isArchiveFile(absolute));
  const savedHashes = new Map<ComparableFile, string>();
  const used = new Set<ComparableFile>();
  const onlyInArchive: string[] = [];

  for (const source of sources) {
    const candidates = saved.filter((file) => file.size === source.size && !used.has(file));
    const mayBeInArchive = archives.length > 0 && isImageFileName(source.absolute);
    if (candidates.length === 0 && !mayBeInArchive) return 'mismatch';
    const hash = await hashFile(source.absolute, options);
    if (hash === null) return 'canceled';
    let match: ComparableFile | null = null;
    for (const candidate of candidates) {
      const known = savedHashes.get(candidate) ?? (await hashFile(candidate.absolute, options));
      if (known === null) return 'canceled';
      savedHashes.set(candidate, known);
      if (known !== hash) continue;
      match = candidate;
      break;
    }
    if (match) used.add(match);
    else if (mayBeInArchive) onlyInArchive.push(hash);
    else return 'mismatch';
  }
  return onlyInArchive.length === 0
    ? 'match'
    : matchInsideArchives(onlyInArchive, archives, options);
}

/** 同じ大きさのものを数え、1 つずつ取り出せるようにする */
function createSizePool() {
  const counts = new Map<number, number>();
  return {
    add: (size: number) => counts.set(size, (counts.get(size) ?? 0) + 1),
    take: (size: number): boolean => {
      const count = counts.get(size) ?? 0;
      if (count > 0) counts.set(size, count - 1);
      return count > 0;
    }
  };
}

/**
 * `matchSavedFiles` の、中身を読まない版。元のファイルと同じ大きさのものが、全部保存先にあるか。
 * **大きさが同じで中身だけ違うものは見分けられない**ので、人が選んだときだけ使う。
 */
export async function matchSavedSizes(
  sources: readonly ComparableFile[],
  saved: readonly ComparableFile[]
): Promise<Exclude<SavedMatch, 'canceled'>> {
  if (sources.length === 0) return 'mismatch';
  const files = createSizePool();
  for (const { size } of saved) files.add(size);
  const rest = sources.filter(({ size }) => !files.take(size));
  if (rest.length === 0) return 'match';
  if (!rest.every(({ absolute }) => isImageFileName(absolute))) return 'mismatch';

  const pages = createSizePool();
  for (const { absolute } of saved) {
    if (!isArchiveFile(absolute)) continue;
    for (const size of await listCbzImageSizes(absolute)) pages.add(size);
  }
  return rest.every(({ size }) => pages.take(size)) ? 'match' : 'mismatch';
}
