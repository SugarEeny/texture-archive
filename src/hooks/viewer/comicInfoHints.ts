/**
 * 責務: cbz 同梱 ComicInfo と DB ページ属性の合成結果（PageHintSource）を
 *       buildPageGroups が使えるヒントへ変換する純関数。合成後のヒントへ
 *       psd ページの強制単独表示を上乗せする withForcedSinglePages も持つ
 * 利用元: useViewerOrchestrator
 * 依存: mergePageAttributes（合成済みの PageHintSource を渡してもらう。ComicInfo 単体は扱わない）
 * 注意: doublePage は合成側で cbz の「省略」と「明示 false」を区別済み（省略は null）。
 *       ここでは 3 値をそのまま forceSingle（true）/ forcePair（false）へ振り分けるだけで、
 *       null（未指定）はどちらにも入れず既存の自動判定（isWide）に委ねる。
 *       withForcedSinglePages は psd ページの判定（findPsdPageNumbers）自体には依存しない
 *       — 呼び出し側（useViewerOrchestrator）が求めた Set を受け取るだけにして結合を弱くする
 */
import type { PageHintSource, PageHintPage } from './mergePageAttributes';

/**
 * 見開きペアの開始位置をずらす「表紙」扱いの Type。FrontCover だけ。
 * InnerCover は「表紙の内側（表2）」で次のページと向かい合うので、単独にするとペアがずれる。
 * 扉（中表紙）を単独にしたい時は Type ではなく doublePage=true（単独表示）で表す
 * （書き出した ComicInfo.xml でも他のリーダーが同じ見え方になる）。BackCover は末尾なので含めない
 */
const COVER_TYPES = new Set(['FrontCover']);

/**
 * 1ページ目から連続する表紙の枚数。表紙が無ければ 1 を返し、従来の
 * 「1ページ目は必ず単独」を維持する（ComicInfo で既存の見え方を壊さないため）。
 */
function countCoverPages(pages: PageHintPage[]): number {
  const byPage = new Map<number, PageHintPage>();
  for (const page of pages) byPage.set(page.page, page);

  let count = 0;
  while (COVER_TYPES.has(byPage.get(count + 1)?.type ?? '')) count++;
  return Math.max(count, 1);
}

export type PageGroupHints = {
  /** 先頭から単独表示にするページ数（表紙の枚数）。表紙が無い cbz でも最低 1 */
  coverPages: number;
  /** 単独表示を強制するページ番号（1 始まり）。doublePage === true */
  forceSingle: ReadonlySet<number>;
  /** 見開き（ペア）を強制するページ番号（1 始まり）。doublePage === false（明示のみ） */
  forcePair: ReadonlySet<number>;
};

export function buildPageGroupHints(source: PageHintSource | null): PageGroupHints | null {
  if (!source) return null;

  const forceSingle = new Set<number>();
  const forcePair = new Set<number>();
  for (const page of source.pages) {
    if (page.doublePage === true) forceSingle.add(page.page);
    else if (page.doublePage === false) forcePair.add(page.page);
  }

  return { coverPages: countCoverPages(source.pages), forceSingle, forcePair };
}

/**
 * psd ページ（psdPages）を forceSingle に足し、forcePair から外した新しいヒントを返す
 * （見開きレイアウトでも psd ページは単独表示にする。表示済みかどうかは問わない）。
 * hints が null でも psdPages があれば buildPageGroups の既定値（coverPages: 1 等）を作る。
 * psdPages が空なら hints をそのまま返す（同じ参照）
 */
export function withForcedSinglePages(
  hints: PageGroupHints | null,
  psdPages: ReadonlySet<number>
): PageGroupHints | null {
  if (psdPages.size === 0) return hints;

  const base: PageGroupHints = hints ?? {
    coverPages: 1,
    forceSingle: new Set(),
    forcePair: new Set()
  };
  const forceSingle = new Set(base.forceSingle);
  const forcePair = new Set(base.forcePair);
  for (const page of psdPages) {
    forceSingle.add(page);
    forcePair.delete(page);
  }
  return { coverPages: base.coverPages, forceSingle, forcePair };
}
