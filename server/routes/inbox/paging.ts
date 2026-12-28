/**
 * `/api/inbox` 配下の一覧が共有するページング規則。
 *
 * 採録の一覧と購入の一覧でクエリ名も既定値も揃える。別々に持つと、片方だけ上限を
 * 変えたときに「同じ画面のはずなのに挙動が違う」が生まれる。
 */

/**
 * 一覧のページング規則。クエリ名（`page` / `pageSize`）と既定値は
 * `GET /api/contents`（`routes/contents/list.ts`）に揃える。
 *
 * 上限だけは向こうに無いのでここで持つ。採録は payload を丸ごと載せて返すため、
 * `pageSize=100000` の一撃でメモリを踏み抜けるようにしない（丸めるだけで 400 にはしない —
 * 一覧は検索であって投函ではないので、拡張の実装ミスで読めなくなる方が困る）。
 */
export const COLLECTED_LIST_LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 100
} as const;

/** ページ番号。数値でない / 1 未満は 1 へ丸める（一覧が読めなくなる方が困るので 400 にしない） */
export function parsePage(raw: unknown): number {
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

/** 1ページの件数。既定は contents 一覧に揃え、上限を超える指定は丸める */
export function parsePageSize(raw: unknown): number {
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return COLLECTED_LIST_LIMITS.defaultPageSize;
  return Math.min(parsed, COLLECTED_LIST_LIMITS.maxPageSize);
}
