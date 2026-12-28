/**
 * 責務: ページ属性（ComicPageType 語彙）の選択肢ラベル整形と、cbz 由来の値を
 *       説明する 1 行ヒント文言の組み立て
 * 利用元: PageAttributeSection（ビューアーのページ情報モーダル）/ pageAttributeBadges
 *       （ギャラリーのバッジ）
 * 依存: types/pageAttribute の ComicPageType（型のみ）/ types/comicInfo の ComicInfo
 * 注意: ラベルの実体は `COMIC_PAGE_TYPE_LABEL` に固定し、`Record<ComicPageType, string>` で
 *       全語彙の網羅を型で強制する（キー漏れはコンパイルエラー）。並び順は
 *       `server/routes/contents/pageAttributesSchema.ts` の `COMIC_PAGE_TYPES` と一致させる
 *       必要があるが、そちらは値（配列）なので実装コードからは import しない
 *       （`src/types/pageAttribute.ts` の取り決め）。一致はテスト側でだけ
 *       `COMIC_PAGE_TYPES` を import して機械的に検証する。`comicPageTypeLabel` は語彙外・
 *       未知の文字列（cbz の自由入力）を受けても例外を投げず null を返す。
 */
import type { ComicPageType } from '../types/pageAttribute';
import type { ComicInfo } from '../types/comicInfo';

const COMIC_PAGE_TYPE_LABEL: Record<ComicPageType, string> = {
  FrontCover: '表紙',
  InnerCover: '表紙の裏',
  Story: '本編',
  Advertisement: '広告',
  Editorial: '編集ページ',
  Letters: '読者投稿',
  Preview: '予告',
  BackCover: '裏表紙',
  Roundup: 'まとめ',
  Other: 'その他',
  Deleted: '削除済み'
};

export const COMIC_PAGE_TYPE_OPTIONS: ReadonlyArray<{ value: ComicPageType; label: string }> = (
  Object.keys(COMIC_PAGE_TYPE_LABEL) as ComicPageType[]
).map((value) => ({ value, label: COMIC_PAGE_TYPE_LABEL[value] }));

function isComicPageType(value: string): value is ComicPageType {
  return Object.prototype.hasOwnProperty.call(COMIC_PAGE_TYPE_LABEL, value);
}

/** 語彙内の type をラベルへ変換する。語彙外・未知の文字列は null */
export function comicPageTypeLabel(type: string): string | null {
  return isComicPageType(type) ? COMIC_PAGE_TYPE_LABEL[type] : null;
}

/**
 * cbz 同梱 ComicInfo にそのページの指定があれば「cbz の ComicInfo にある値: 表紙 / 単独表示 /
 * 章題「…」（DB に保存すると上書きされます）」のような 1 行を返す。何も無ければ null。
 * 「上書きされる」まで含めて文言をここで組む（表示側は info アイコンを添えるだけ）。
 *
 * type は ComicInfo.xml の自由入力属性で語彙が保証されないため、既知の ComicPageType のみラベル化する
 * （不明な値は不整合として無視し、他の情報だけで組み立てる）。doublePage は「明示 true」だけを拾う
 * （false は「省略」と規格上区別できないため、mergePageAttributes と同様に無視する）。
 */
export function describeCbzHint(comicInfo: ComicInfo | null, page: number): string | null {
  const p = comicInfo?.pages.find((pg) => pg.page === page);
  const toc = comicInfo?.toc.find((t) => t.page === page);

  const parts: string[] = [];
  const label = p?.type ? comicPageTypeLabel(p.type) : null;
  if (label) parts.push(label);
  if (p?.doublePage === true) parts.push('単独表示');
  if (toc) parts.push(`章題「${toc.title}」`);

  return parts.length > 0
    ? `cbz の ComicInfo にある値: ${parts.join(' / ')}（DB に保存すると上書きされます）`
    : null;
}
