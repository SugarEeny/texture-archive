// チャンクをまたぐページ位置の計算。レイアウト非依存の純関数として保つ
// （ページ数の実測/推定は pagesOf として注入する契約）。

/** ページの所在（チャンク index とチャンク内ローカルページ） */
export interface PageRef {
  chunkIndex: number;
  page: number;
}

/**
 * from から delta ページ進んだ（負なら戻った）位置を返す。文書の外へ出るなら null。
 *
 * 単ページ送りは ±1 で足りるが、見開きは中央スプレッド (p, p+1)・次スプレッド (p+2, p+3)・
 * 前スプレッド (p-2, p-1) を先読み描画するため ±1..±3 を要求する。
 *
 * pagesOf はチャンクのページ数（現在チャンクは実測値・隣接チャンクは summary の推定値）。
 * 推定が外れても「隣ページの描画が1ページずれる」だけで、実測後に取り直される。
 */
export function refAt(
  from: PageRef,
  delta: number,
  chunkCount: number,
  pagesOf: (chunkIndex: number) => number
): PageRef | null {
  if (chunkCount <= 0) return null;
  // 0 ページを返す壊れた推定でループが停止しなくなるのを防ぐ
  const pagesAt = (i: number) => Math.max(1, pagesOf(i));

  let chunkIndex = from.chunkIndex;
  let page = from.page + delta;

  while (page < 0) {
    if (chunkIndex === 0) return null;
    chunkIndex -= 1;
    page += pagesAt(chunkIndex);
  }
  while (page >= pagesAt(chunkIndex)) {
    if (chunkIndex + 1 >= chunkCount) return null;
    page -= pagesAt(chunkIndex);
    chunkIndex += 1;
  }
  return { chunkIndex, page };
}
