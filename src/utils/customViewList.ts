/**
 * 責務: カスタムビュー配列の並び替え・複製（純粋関数）
 * 利用元: useCustomViews（サイドバーの `…` メニュー）
 * 依存: なし
 * 注意: 配列順がそのまま表示順・保存順を兼ねる。変化が無いときは受け取った配列を
 *       そのまま返し、呼び出し側は同一参照かどうかで「保存不要」を判定する。
 */
import type { CustomView } from '../types/customView';

/** ビュー名の最大長。server/helpers/appSettings/schema.ts の `name: z.string().max(50)` と同値 */
const MAX_NAME_LENGTH = 50;
const COPY_SUFFIX = ' のコピー';

/** 複製時の名前。上限を超える場合は元の名前側を切って接尾辞を必ず残す */
export function buildCopyName(name: string): string {
  const base = name.slice(0, MAX_NAME_LENGTH - COPY_SUFFIX.length);
  return `${base}${COPY_SUFFIX}`;
}

/** 指定ビューの複製を元の直下へ挿入した配列を返す。id が無ければ元の配列 */
export function duplicateViewAt(views: CustomView[], id: string, newId: string): CustomView[] {
  const index = views.findIndex((v) => v.id === id);
  if (index < 0) return views;
  const copy: CustomView = { ...views[index], id: newId, name: buildCopyName(views[index].name) };
  return [...views.slice(0, index + 1), copy, ...views.slice(index + 1)];
}

/** 指定ビューを delta 分だけ隣と入れ替えた配列を返す。端や未知の id なら元の配列 */
export function moveViewBy(views: CustomView[], id: string, delta: -1 | 1): CustomView[] {
  const from = views.findIndex((v) => v.id === id);
  if (from < 0) return views;
  const to = from + delta;
  if (to < 0 || to >= views.length) return views;
  const next = [...views];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
