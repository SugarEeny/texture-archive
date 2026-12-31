/** 続いているページの番号（始まりと終わり。両端を含む） */
export type PageRange = [number, number];

function mergeRanges(ranges: readonly PageRange[]): PageRange[] {
  const merged: PageRange[] = [];
  for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

/**
 * ファイルの番号を範囲にまとめる。番号で並んでいるとは言えなければ null。
 * 番号の無いものが 1 つだけなら 1 枚目とみなす（`98765432.jpg` の次が `98765432 (1).jpg`）。
 */
export function pageRangesOf(pages: readonly (number | null)[]): PageRange[] | null {
  const numbered = pages.filter((page) => page !== null);
  const unnumberedCount = pages.length - numbered.length;
  if (numbered.length === 0 || unnumberedCount > 1) return null;
  const first = Math.min(...numbered);
  if (unnumberedCount === 1) {
    if (first === 0) return null;
    numbered.push(first - 1);
  }
  if (new Set(numbered).size < numbered.length) return null;
  return mergeRanges(numbered.map((page) => [page, page]));
}

export function pagesOverlap(a: readonly PageRange[], b: readonly PageRange[]): boolean {
  return a.some((x) => b.some((y) => x[0] <= y[1] && y[0] <= x[1]));
}

/** 合わせたときに抜けている番号。番号は 0 か 1 から始まるものとみなす */
export function missingPages(groups: readonly (readonly PageRange[])[]): PageRange[] {
  const missing: PageRange[] = [];
  let next: number | null = null;
  for (const [from, to] of mergeRanges(groups.flat())) {
    const expected: number = next ?? Math.min(from, 1);
    if (from > expected) missing.push([expected, from - 1]);
    next = to + 1;
  }
  return missing;
}
