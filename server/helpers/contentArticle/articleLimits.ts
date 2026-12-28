/**
 * 記事本文の上限（文字数）。記事 API の検証（`articleBodySchema.ts`）と、記事 API の JSON の
 * ボディ上限（`jsonBodyParsers.ts`）が同じ値を見る — 片方だけ上げると、検証は通るのに
 * ボディが 413 で切られる（実際にそうなっていた）。
 */
export const ARTICLE_BODY_MAX = 200_000;
