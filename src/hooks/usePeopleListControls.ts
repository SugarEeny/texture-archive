import { useMemo, useState } from 'react';
import { useFavorites } from './useFavorites';
import { useTableSort } from './useTableSort';
import type { PeopleCardPerson } from '../components/people/PeopleCard';
import type { FavoriteKind } from '../services/api';
import { matchesMasterSearch } from '@/utils/masterListFilter';

/** お気に入り情報をマージした行。favoriteOrder は「お気に入り順」ソート専用のキー */
export type PeopleListRow<T> = T & {
  isFavorite: boolean;
  /**
   * 登録時刻の符号を反転した値。未登録は null。
   * useTableSort は null を（方向に関係なく）末尾へ回すため、これ1キーで
   * 「お気に入りが先頭・登録が新しい順・未登録は末尾」が成立する。
   * boolean を直接キーにすると false < true で未登録が先頭に来てしまう
   */
  favoriteOrder: number | null;
};

/**
 * クリエイター / パブリッシャー / シリーズ一覧に共通の絞り込み・並べ替え・お気に入り操作。
 * 3ページは表示するラベルが違うだけで挙動が完全に同じなので、状態はここへ集約する。
 * 絞り込みは名前のほか別名・読み（パブリッシャーのみ）にも当てる。
 */
export function usePeopleListControls<
  T extends PeopleCardPerson & { aliases: readonly string[]; nameReading?: string | null }
>(kind: FavoriteKind, people: T[]) {
  const { favoritedAtById, toggle } = useFavorites(kind);
  const [search, setSearch] = useState('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);

  const merged = useMemo<PeopleListRow<T>[]>(
    () =>
      people.map((p) => {
        const favoritedAt = favoritedAtById.get(p.id);
        return {
          ...p,
          isFavorite: favoritedAt !== undefined,
          favoriteOrder: favoritedAt === undefined ? null : -favoritedAt
        };
      }),
    [people, favoritedAtById]
  );

  const filtered = useMemo(() => {
    return merged.filter((p) => {
      if (favoriteOnly && !p.isFavorite) return false;
      // 名前・別名・読みに当てる（マスタ一覧のタブと同じ規則）
      return matchesMasterSearch(p, search);
    });
  }, [merged, search, favoriteOnly]);

  const { sorted, sortKey, sortDir, toggleSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );

  // スクロール位置を覚えるのは既定状態（絞り込みなし・ソートなし）のときだけ。
  // 復元が起きるのはマウント直後＝すべて初期値の瞬間に限られるため、それ以外の状態の
  // 位置を保存しても別条件の一覧へ誤って適用されるだけになる
  const storageKey = !search && !sortKey && !favoriteOnly ? `people:${kind}` : undefined;

  return {
    search,
    setSearch,
    favoriteOnly,
    setFavoriteOnly,
    rows: sorted as unknown as PeopleListRow<T>[],
    sortKey: sortKey as string | null,
    sortDir,
    toggleSort,
    storageKey,
    onToggleFavorite: toggle
  };
}
