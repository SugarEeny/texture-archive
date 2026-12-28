import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  subscribeFavorites,
  getFavorites,
  ensureFavoritesLoaded,
  toggleFavorite
} from '../utils/favoritesStore';
import type { FavoriteKind } from '../services/api';

/** 未取得（null）のときに返す固定参照。毎回 new Map() を作ると購読側が無駄に再レンダーする */
const EMPTY: ReadonlyMap<number, number> = new Map();

/**
 * 指定した種別のお気に入り（id → 登録時刻）と、その付け外し。
 *
 * 実体はモジュールストア（favoritesStore）が単一の真実で、一覧の星・絞り込み・
 * 詳細ページの星がすべて同じ Map を見る。よって詳細ページで付けて一覧へ戻っても
 * 再取得なしで反映される（overview の再取得は VirtuosoGrid のスクロール位置を壊すため避けたい）。
 * toggle は楽観更新なので、呼び出し側は完了を待たなくてよい。
 */
export function useFavorites(kind: FavoriteKind) {
  const state = useSyncExternalStore(subscribeFavorites, getFavorites);

  useEffect(() => {
    void ensureFavoritesLoaded();
  }, []);

  const toggle = useCallback(
    (id: number, next: boolean) => {
      void toggleFavorite(kind, id, next);
    },
    [kind]
  );

  return {
    favoritedAtById: state?.[kind] ?? EMPTY,
    isLoaded: state !== null,
    toggle
  };
}
