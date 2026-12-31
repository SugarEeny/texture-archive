import { hashFile, type ByteRange, type HashOptions } from './fileHash';
import type { ImportFile } from './groupImportUnits';
import { resolveImportPath } from './importRoot';

interface ComparableUnit {
  key: string;
  files: readonly ImportFile[];
}

/**
 * 比べ方。どちらも、大きさが違えば読まずに別のものとする。
 * quick = 先頭と末尾だけを読む（大きなファイルを全部読まない）/ full = 中身を全部読む
 */
export type SameContentsMode = 'quick' | 'full';

export interface CompareOptions extends HashOptions {
  mode: SameContentsMode;
}

/** quick で、先頭と末尾からそれぞれ読む量 */
const EDGE_BYTES = 64 * 1024;

const readBytesOf = (size: number, mode: SameContentsMode) =>
  mode === 'full' ? size : Math.min(size, EDGE_BYTES * 2);

/** 読む範囲（end は含む）。小さいファイルは quick でも全部になる */
function rangesOf(size: number, mode: SameContentsMode): ByteRange[] {
  if (mode === 'full' || size <= EDGE_BYTES * 2) return [{ start: 0, end: Infinity }];
  return [
    { start: 0, end: EDGE_BYTES - 1 },
    { start: size - EDGE_BYTES, end: size - 1 }
  ];
}

/** 読めない・途中で中止したときは null（違うものとして扱う） */
async function hashUnitFile(
  rootRealPath: string,
  { relPath, size }: ImportFile,
  { mode, ...options }: CompareOptions
): Promise<string | null> {
  try {
    const absolute = await resolveImportPath(rootRealPath, relPath);
    return await hashFile(absolute, options, rangesOf(size, mode));
  } catch {
    return null;
  }
}

/** 中身のファイルが全部 `other` に入りうるか。大きさだけで分かるうちは中身を読まない */
function sizesFitIn(unit: ComparableUnit, other: ComparableUnit): boolean {
  const counts = new Map<number, number>();
  for (const { size } of other.files) counts.set(size, (counts.get(size) ?? 0) + 1);
  return unit.files.every(({ size }) => {
    const left = counts.get(size) ?? 0;
    counts.set(size, left - 1);
    return left > 0;
  });
}

/** 多い方を残す。sort は安定なので、同じ数なら渡した順 */
const largestFirst = (units: readonly ComparableUnit[]) =>
  [...units].sort((a, b) => b.files.length - a.files.length);

/** 比べるのに読む量の見込み。途中で違うと分かれば、実際に読む量はこれより少ない */
export function plannedReadBytes(units: readonly ComparableUnit[], mode: SameContentsMode): number {
  const planned = new Map<string, number>();
  const sorted = largestFirst(units);
  sorted.forEach((unit, i) => {
    const sizes = new Set(unit.files.map((file) => file.size));
    for (const other of sorted.slice(0, i)) {
      if (!sizesFitIn(unit, other)) continue;
      const files = [...unit.files, ...other.files.filter((file) => sizes.has(file.size))];
      for (const { relPath, size } of files) planned.set(relPath, readBytesOf(size, mode));
    }
  });
  return [...planned.values()].reduce((sum, bytes) => sum + bytes, 0);
}

/**
 * 中身が全部ほかの件に入っている件を探し、`その件の key → 残す件の key` を返す。
 * 渡すのは同じ作品に当たった件だけにすること（大きさが同じファイルは中身を読む）。
 */
export async function findSameContents(
  rootRealPath: string,
  units: readonly ComparableUnit[],
  options: CompareOptions
): Promise<Map<string, string>> {
  const hashes = new Map<string, Promise<string | null>>();
  const hashOf = (file: ImportFile) => {
    const known = hashes.get(file.relPath) ?? hashUnitFile(rootRealPath, file, options);
    hashes.set(file.relPath, known);
    return known;
  };

  const isContained = async (unit: ComparableUnit, other: ComparableUnit): Promise<boolean> => {
    const used = new Set<ImportFile>();
    for (const file of unit.files) {
      if (options.isCanceled()) return false;
      const hash = await hashOf(file);
      if (hash === null) return false;
      let match: ImportFile | null = null;
      for (const candidate of other.files) {
        if (used.has(candidate) || candidate.size !== file.size) continue;
        if ((await hashOf(candidate)) !== hash) continue;
        match = candidate;
        break;
      }
      if (match === null) return false;
      used.add(match);
    }
    return true;
  };

  const kept: ComparableUnit[] = [];
  const same = new Map<string, string>();
  for (const unit of largestFirst(units)) {
    let owner: ComparableUnit | null = null;
    for (const other of kept) {
      if (!sizesFitIn(unit, other) || !(await isContained(unit, other))) continue;
      owner = other;
      break;
    }
    if (owner) same.set(unit.key, owner.key);
    else kept.push(unit);
  }
  return same;
}
