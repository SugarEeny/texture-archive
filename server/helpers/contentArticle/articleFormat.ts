// 記事の本文ファイルの形式。純関数のみ（Node 依存なし・フロントからも import する）。

export const ARTICLE_FORMATS = ['md', 'html'] as const;
export type ArticleFormat = (typeof ARTICLE_FORMATS)[number];

/**
 * 拡張子から形式を返す。大文字の拡張子も受ける。対象外は null。
 * `.html` は今は読み書きせず、将来の分岐点として形式の判定にだけ現れる。
 */
export function articleFormatOf(fileName: string | null | undefined): ArticleFormat | null {
  if (!fileName) return null;
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  return (ARTICLE_FORMATS as readonly string[]).includes(ext) ? (ext as ArticleFormat) : null;
}
