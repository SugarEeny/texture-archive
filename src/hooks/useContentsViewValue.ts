/**
 * 責務: 作品一覧の表示設定から DOM 構造に関わる 1 値だけを primitive で購読する
 * 利用元: ContentList（viewMode / tile.showTitle / tile.showBadge）/ ContentsPage（viewMode）/
 *       ContentsViewControl（ヘッダーアイコンの viewMode）
 * 依存: contentsViewStore
 * 注意: 列数・幅・余白・角丸・サムネの収め方のような「CSS 変数だけで反映できる値」はここを
 *       経由せず useContentsViewVars（グリッドへの直接 DOM 書き込み）に任せる。ここは
 *       primitive を返すため、無関係な設定変更（例: 角丸を変えた）では再レンダーが起きない
 *       （useSyncExternalStore は getSnapshot の戻り値が Object.is で同じなら再レンダーしない）。
 */
import { useSyncExternalStore } from 'react';
import { subscribeContentsView, getContentsView } from '../utils/contentsViewStore';
import type { ContentsViewSettings } from '../types/contentsView';

export function useContentsViewValue<T extends string | number | boolean>(
  select: (v: ContentsViewSettings) => T
): T {
  return useSyncExternalStore(subscribeContentsView, () => select(getContentsView()));
}
