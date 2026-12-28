/**
 * 作り直しでページ / ファイルが消えた記事内の参照の目印（純関数・文字列処理のみ）。
 * フロントからも import する（`parseTaRef` が解決しない形にしておくことで、
 * 記事画面は「参照できない」注記になり、別の画像を指さない）。
 *
 *   ta:page/3                 → ta:removed/page/3
 *   ta:content/5/file/2       → ta:removed/content/5/file/2
 *
 * 元の参照を残すのは、本文から何が消えたか分かるようにするため（空文字に潰さない）。
 */
const REMOVED_PATTERN = /^ta:removed\/(?:content\/\d+\/)?(?:page|file)\/\d+$/;

/** `ta:page/3` などの元の参照から、消えた印の形を作る */
export function formatRemovedRef(original: string): string {
  return `ta:removed/${original.slice('ta:'.length)}`;
}

/** 完全一致のときだけ true（`parseTaRef` と同じ流儀） */
export function isRemovedRef(url: string): boolean {
  return REMOVED_PATTERN.test(url);
}
