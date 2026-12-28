// ComicInfo.xml 書き出し（buildComicInfoXml）の入力・出力の型だけを持つファイル。
// import ゼロを保つこと（`pageAttributesSchema.ts` / `dashboard/schema.ts` と同じ流儀。
// フロント側からも type-only で安全に import できる純度が目的）。

/** ComicInfo の <Page> 1件分の書き出し元（DB 側、page は 1 始まり） */
export type ComicInfoSourcePage = {
  page: number;
  type: string | null;
  doublePage: boolean | null;
  bookmark: string | null;
  /** 画像の実測幅高比から求めた「見開きらしさ」。doublePage が null の時だけ効く */
  isWide: boolean | null;
};

/** buildComicInfoXml への入力。DB から集めた 1 作品分のスナップショット */
export type ComicInfoSource = {
  title: string;
  seriesTitle: string | null;
  volNumber: number | null;
  releaseDate: Date | null;
  url: string | null;
  publisherName: string | null;
  maturityRatingId: string | null;
  contentTypeId: string;
  readingDirection: 'rtl' | 'ltr' | null;
  /** creatorTypeId, creatorId 昇順で渡される前提（出力順の決定性を呼び出し側が保証する） */
  creators: Array<{ name: string; creatorTypeId: string }>;
  /** tagId 昇順で渡される前提 */
  tagNames: string[];
  /** 1..N を欠番なく持つ前提（呼び出し側が並べて渡す） */
  pages: ComicInfoSourcePage[];
};

/** 書き出せなかった値（ComicInfo の語彙・カンマ区切りの都合で表現できないもの） */
export type ComicInfoDropped = {
  creators: string[];
  tags: string[];
  pageTypes: number[];
};

export type ComicInfoBuildResult = {
  xml: string;
  dropped: ComicInfoDropped;
};

/** cbz 内に既存の ComicInfo.xml が無い / mdc 製 / 他ツール製、のいずれか（Phase 3 の上書き可否判定に使う） */
export type ComicInfoExisting = 'none' | 'mdc' | 'foreign';
