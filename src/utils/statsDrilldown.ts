/**
 * 統計の各行から作品一覧へ飛ぶリンクの組み立て。
 *
 * texture-archive は絞り込みを URL クエリ文字列で表現している（`useFilterState` の `FILTER_PARAM_KEYS`）ので、
 * ドリルダウンはリンクを組み立てるだけで済む。**サーバ側のフィルタ実装（`filterBuilder.ts`）が
 * 実際に読むキーだけを使う**こと — 統計に出ている数字とドリルダウン先の件数が食い違うと、
 * どちらが正しいのか利用者には判断できない。
 *
 * **意図的に用意していないもの**（既存フィルタで同じ母集団を表現できないため）:
 *   - 「タグが1件も付いていない作品」— `notag` は「指定したタグを含まない」であって
 *     「タグ0件」ではない
 *   - 「未評価の作品」— 統計側は score が 0 か null を未評価として数えるが、
 *     フィルタの `sunset=1` は `score: null` だけを拾う。`Content.score` の既定値が 0 なので
 *     両者の母集団はほとんど重ならない
 */

const CONTENTS_PATH = '/contents';

function toUrl(params: Record<string, string>): string {
  return `${CONTENTS_PATH}?${new URLSearchParams(params).toString()}`;
}

/** 種別の内訳から、その種別の作品一覧へ */
export function contentTypeDrilldown(contentTypeId: string): string {
  return toUrl({ ct: contentTypeId });
}

/** タグの行から、そのタグが付いた作品一覧へ */
export function tagDrilldown(tagId: number): string {
  return toUrl({ tag: String(tagId) });
}

/** 巻抜けの行から、そのシリーズの作品一覧へ */
export function seriesDrilldown(seriesId: number): string {
  return toUrl({ seriesId: String(seriesId) });
}

/** ゴミ箱の統計から、ゴミ箱の一覧へ（非 admin は一覧側で 403 になる） */
export function trashDrilldown(): string {
  return toUrl({ trash: 'true' });
}

/** ランキングの行から作品詳細へ */
export function contentDrilldown(contentId: number): string {
  return `${CONTENTS_PATH}/${contentId}`;
}
