import type { DocTocEntry } from './documentModel';

/**
 * offset 以下で最大の offset を持つ目次エントリ（= 現在位置の章）。TOC が空、または
 * offset が先頭の見出しより前なら null。
 *
 * toc は blocks 走査順に構築されるため offset 昇順が保証されている（documentModel.ts の正準形）。
 * level は問わない: 小見出しに入ればそれが「現在の章」になる。
 */
export function activeTocEntry(toc: DocTocEntry[], offset: number): DocTocEntry | null {
  let active: DocTocEntry | null = null;
  for (const entry of toc) {
    if (entry.offset > offset) break;
    active = entry;
  }
  return active;
}
