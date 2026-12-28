/**
 * 責務: cbz 同梱の ComicInfo とユーザー入力の DB ページ属性をページ単位で合成する純関数
 * 利用元: useViewerOrchestrator（buildPageGroupHints へ渡す前段）
 * 依存: types/comicInfo（cbz 側）/ types/pageAttribute（DB 側、page は 1 始まり）
 * 注意: DB 行はページを丸ごと置換する（type/doublePage を cbz とフィールド単位で混ぜない）。
 *       cbz の doublePage=false は規格上「省略」と区別できないため null（未指定）に丸めて
 *       いるが、DB の false は明示的な「見開きにしない」指示なのでそのまま残す。
 */
import type { ComicInfo, ComicInfoTocEntry } from '../../types/comicInfo';
import type { PageAttribute } from '../../types/pageAttribute';

export type PageHintPage = { page: number; type: string | null; doublePage: boolean | null };

/** cbz 由来と DB 由来をページ単位で合成した表示制御の元。direction は扱わない（作品の綴じ方向は別関心） */
export type PageHintSource = { pages: PageHintPage[]; toc: ComicInfoTocEntry[] };

export function mergePageAttributes(
  comicInfo: ComicInfo | null,
  attributes: PageAttribute[]
): PageHintSource | null {
  if (!comicInfo && attributes.length === 0) return null;

  const pages = new Map<number, PageHintPage>();
  for (const p of comicInfo?.pages ?? []) {
    pages.set(p.page, { page: p.page, type: p.type, doublePage: p.doublePage ? true : null });
  }

  const toc = new Map<number, string>();
  for (const t of comicInfo?.toc ?? []) toc.set(t.page, t.title);

  for (const attr of attributes) {
    pages.set(attr.page, { page: attr.page, type: attr.type, doublePage: attr.doublePage });
    if (attr.bookmark === null) toc.delete(attr.page);
    else toc.set(attr.page, attr.bookmark);
  }

  return {
    pages: [...pages.values()].sort((a, b) => a.page - b.page),
    toc: [...toc.entries()]
      .map(([page, title]) => ({ page, title }))
      .sort((a, b) => a.page - b.page)
  };
}
