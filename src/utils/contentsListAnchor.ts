/**
 * 責務: 表示形式（viewMode）切替で ContentList が key 変更により再マウントされても、
 *       見ていた作品のだいたいの位置（何番目を見ていたか）を橋渡しする小さなモジュールストア。
 * 利用元: ContentList のみ（rangeChanged で書き込み・マウント時に読む）
 * 注意: sessionStorage の grid-state（POP 復元、ContentList.tsx の useContentListScrollState 経由）
 *       とは別の仕組み。あちらはブラウザ「戻る」向けに正確な scrollTop を永続化するのに対し、
 *       こちらは「今どのモードで見ていても最後に見えていた index」をメモリ上でだけ橋渡しする
 *       一時的なもの（永続化しない・タブを閉じたら消えてよい）。
 *       cacheKey が一致しない読み出しは null（別の検索条件へ前回位置を持ち込まない）。
 */
let anchor: { cacheKey: string; index: number } | null = null;

export function setContentsListAnchor(cacheKey: string, index: number): void {
  anchor = { cacheKey, index };
}

export function getContentsListAnchorIndex(cacheKey: string): number | null {
  if (!anchor || anchor.cacheKey !== cacheKey) return null;
  return anchor.index;
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetContentsListAnchorForTest(): void {
  anchor = null;
}
