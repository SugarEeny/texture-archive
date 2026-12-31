import type { ImportFile } from './groupImportUnits';
import { parseStoredUnit } from './importItemRows';
import type { ImportUnitFinder, ImportUnitGrouping, ImportUnitRef } from './importUnitFiles';
import type { PageRange } from './pageRanges';

/** 範囲を、ページの順に並んだファイルと同じ数の番号に戻す */
function pageNumbers(ranges: readonly PageRange[]): number[] {
  return ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));
}

/** つなぐ順。番号の無いものは後ろに置き、渡した順のままにする */
function mergePages(units: readonly { files: ImportFile[]; pages: number[] | null }[]) {
  const all = units.flatMap(({ pages }) => pages ?? []);
  const isDistinct = units.every(({ pages }) => pages !== null) && new Set(all).size === all.length;
  if (!isDistinct) {
    return [...units]
      .sort((a, b) => (a.pages?.[0] ?? Infinity) - (b.pages?.[0] ?? Infinity) || 0)
      .flatMap(({ files }) => files);
  }
  return units
    .flatMap(({ files, pages }) => files.map((file, i) => ({ file, page: pages?.[i] ?? 0 })))
    .sort((a, b) => a.page - b.page)
    .map(({ file }) => file);
}

/**
 * 1 作品のファイルを、本体と続きのページを合わせてページの順に返す。
 * 走査の後に 1 つでも変わっていれば null。
 */
export async function findWorkFiles(
  finder: ImportUnitFinder,
  grouping: ImportUnitGrouping,
  items: readonly (ImportUnitRef & { parsed: string })[]
): Promise<ImportFile[] | null> {
  const units: { files: ImportFile[]; pages: number[] | null }[] = [];
  for (const item of items) {
    const { files, unchanged } = await finder.find(grouping, item);
    if (!unchanged) return null;
    const { pageRanges } = parseStoredUnit(item.parsed);
    const pages = pageRanges === null ? null : pageNumbers(pageRanges);
    units.push({ files, pages: pages?.length === files.length ? pages : null });
  }
  return units.length === 1 ? units[0].files : mergePages(units);
}
